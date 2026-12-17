# 侦查与主线选择

> 主题：x265 的编码器，为什么先把自己压坏的画面解一遍？  
> 语料：`/Users/haizhohuang/Project/Multicorewareinc/x265`（只读；commit `9bb47b765b438f136364848fd4592fc692a8cf77`，2026-11-10）  
> 读者：有一点编程基础、没接触过视频编码器的开发者。

## 结论卡

- **一句话结论**：x265 做预测时用的不是原始画面，而是编码器自己按解码规则重建出来的画面；每压完一块，它就把这份「有损的重建结果」写回共同状态，下一块、下一帧都从这个状态继续。
- **选定的主线困惑**：编码器手里明明有原始画面，为什么预测下一块、下一帧时，却要拿自己刚刚压坏又解出来的重建图当参考？
- **为什么选它**：这个困惑能直接用一句话感知，沿着它可以从公开 API 走到帧内/帧间预测、残差、变换、量化、重建、环路滤波、参考帧队列和码流输出；反直觉点（「编码器内部先模拟解码器」）够硬，结尾也能用同一个问题闭环。

## 入口点

- **请求入口**：C API `x265_encoder_encode()`，定义在 `source/encoder/api.cpp:425`；它把 `enc` 转成 `Encoder*`，在 `source/encoder/api.cpp:596` 调 `encoder->encode(pic_in, pic_out)`。
- **帧级执行入口**：`Encoder::encode()`（`source/encoder/encoder.cpp:1488`）负责把输入送进编码流水线；`Encoder::create()` 在 `source/encoder/encoder.cpp:311` 创建 `FrameEncoder`，由 `FrameEncoder` 的线程执行行级编码。
- **核心对象创建**：`FrameEncoder::init()`（`source/encoder/frameencoder.cpp:112`）初始化行编码器，并在 `source/encoder/frameencoder.cpp:317` / `:339` 创建每个线程本地的 `Analysis`。`Analysis` 继承 `Search` 的能力，`compressCTU()` 里的预测、变换/量化、重建和模式选择都在这个对象上发生。
- **一个 64×64 的 CTU** 是它逐块处理的最大单位；默认 `maxCUSize = 64`（`source/common/param.cpp:185`），默认 `rdLevel = 3`（`:248`）。

## 主链路

沿默认配置里的一条典型帧间编码路径：

1. `x265_encoder_encode()` → `Encoder::encode()`。输入帧在这里进入有 lookahead 和 DPB 的帧流水线，之后交给一个 `FrameEncoder`。
2. `FrameEncoder::compressFrame()`（`source/encoder/frameencoder.cpp:444`）开始压一帧；默认开启波前并行（WPP），行被拆成任务交给 `FrameEncoder::processRowEncoder()`（`:1543`）。
3. 行里每到一个 CTU（默认 64×64），`processRowEncoder()` 调 `Analysis::compressCTU()`（调用点 `:1751`，定义 `source/encoder/analysis.cpp:308`）。
4. 对帧间候选，运动补偿从 `slice->m_refReconPicList` 指向的旧帧 `m_reconPic` 里取像素（`source/encoder/frameencoder.cpp:580`；`source/encoder/search.cpp:2433`）。对帧内候选，邻边像素从**当前帧**的 `m_reconPic` 读取（`source/common/predict.cpp:639` 的 `initAdiPattern`）。两条路都不是从 `m_fencPic`（原始输入）取预测值。
5. `Search::encodeResAndCalcRdInterCU()`（`source/encoder/search.cpp:5136`）令 `resiYuv = 原图 − 预测`（`:5152`）；随后 `estimateResidualQT()` / `residualTransformQuantInter()` 做变换与量化，再把量化后的残差加回预测，得到当前候选的重建块（`:5262` 的 `reconYuv->addClip(...)`）。模式选择比较各候选的率失真代价（`updateModeCost()`，`:5287`；公式在 `source/encoder/rdcost.h:94`）。
6. 赢家被复制进帧的 `m_reconPic`（如 `source/encoder/analysis.cpp:1473`；在部分低 RD 等级路径里由 `Analysis::encodeResidue()` 于 `:3960` 完成同样的事）。
7. 重建块不是立刻给下一帧用：`FrameFilter` 的行处理调用 `Deblock::deblockCTU()`（`source/encoder/framefilter.cpp:470` 等）和 SAO 的 `rdoSaoUnitCu()` / `processSaoCTU()`（`:496`、`:503` 等）；`FrameFilter::processPostRow()` 最后才把这一行的 `m_reconRowFlag[row]` 置 1（`framefilter.cpp:670`）。
8. 后续行/帧在取参考前会等对应行重建完成（例如 `source/encoder/frameencoder.cpp:1001` 的 `waitForChange`）；参考表 `m_refReconPicList` 挂的是过滤后的 `m_reconPic`。最终，模式、运动信息和量化系数由熵编码写成比特（`FrameEncoder::encodeSlice()`、`Entropy::encodeCTU()`，`source/encoder/entropy.cpp:1173`），而解码器会照同一套预测 + 残差 + 环路滤波规则重建出与编码器相同的像素。

## 核心抽象

1. **「共同相信的世界」= 重建图**。编码器保存的 `m_reconPic` 不只是给自己检查质量用的副本；它是后续预测真正读取的状态。原始图 `m_fencPic` 在这儿用来算差值和量失真，但不充当预测参考。预测只要走了原图，编码器和解码器就会从两个世界出发。
2. **先量化，再重建，再按重建后的结果算账**。x265 不比较「一个还没被压过的理想方案」；它把候选的量化残差加回预测，算失真，再和写这些决定要花的比特一起算率失真代价（`calcRdCost()` 返回失真加按 `m_lambda2` 放大的比特成本，`rdcost.h:105`）。所以被选中的方案，就是它实际能送进重建状态的那一份。

## 反直觉点

| 位置 / 阶段 | 你以为 A | 实际上 B | 证据锚点 |
|---|---|---|---|
| 帧间预测 | 上一帧的原始图像是参考答案 | 参考像素来自上一帧的重建图，而且挂在 `m_refReconPicList` 上 | `frameencoder.cpp:580`、`search.cpp:2433` |
| 帧内预测 | 当前块左边的原图像素最准 | 邻边样本从当前帧的 `m_reconPic` 读，已经过先前块的重建 | `common/predict.cpp:639` |
| 环路滤波 | 去块和 SAO 只是输出后的美化滤镜 | 它们先改重建图，改完才置就绪标志，供后面的预测使用 | `framefilter.cpp:470`、`:496`、`:670` |
| 模式选择 | 选最接近原图的模式 | 选「失真 + 比特加权成本」最低的方案，而且误差按重建结果量 | `search.cpp:5136`、`:5287`、`rdcost.h:94` |
| 量化 | 丢掉的小数之后还能从原图补回来 | 丢掉的细节进入重建图后就是下一块、下一帧的既定事实，之后只能基于它预测 | `search.cpp:5262`、`analysis.cpp:1473` |

## 可类比点

| 机制 | 日常类比 | 对应关系 |
|---|---|---|
| 预测的参考必须是重建图 | 传话游戏：下一个人听的是上一个人说出来的版本，不是出题人脑子里的原话 | 解码器只拿得到重建图；编码器的「上一个人」也必须拿重建图，否则两个人接的不是同一句话 |
| 量化后重建 | 报价 1234 元按百元取整记成 1200 元；下一轮预算只能从 1200 开始算 | 量化步长把残差取整；重建图保存取整后的世界状态，原图的 34 元差额不再自动回来 |
| 环路滤波在参考之前 | 瓷砖工先把接缝磨平，再让下一间照着这面墙对齐；不是拍完竣工照才美颜 | 去块/SAO 改的是将进入参考表的 `m_reconPic`，不是另外输出一份好看的图 |
| 率失真代价 | 搬家总费用 = 磕坏东西的赔偿 + 打包耗材费；不是单看谁搬得最轻 | 失真像损坏赔偿，比特像耗材费，lambda 把比特折算进同一个账本 |
| 行级等待 | 后厨下一道菜要等上一道菜装盘完成；不能拿还在锅里的半成品当最终样子 | `m_reconRowFlag` 等滤波完成；后续行/帧拿到的是完成态重建像素 |

## 依赖关系

- **主链路必经**：`source/encoder/api.cpp`（公开入口）→ `encoder.cpp`（Encoder 与 FrameEncoder 调度）→ `frameencoder.cpp`（按行 → 按 CTU 调用 Analysis；WPP 同步）→ `analysis.cpp` 与 `search.cpp`（模式、残差、变换/量化、重建、RD 代价）→ `common/predict.cpp`（帧内用重建邻居，帧间取参考重建图）→ `framefilter.cpp` + `common/deblock.cpp` + `encoder/sao.cpp`（环内滤波）→ `common/slice.cpp` / `encoder/dpb.cpp`（参考列表与 DPB）→ `entropy.cpp`（把最终决定写成码流）。
- **旁支**：lookahead / slicetype（怎么决定帧类型与 QP）、ratecontrol（ABR、CRF、VBV 的目标码率）、threadedME / wavefront 调度细节、pixel weight、output/input、multilib、多遍分析、HDR10 metadata、IBC/SCC 扩展、动态 refine 等。它们影响参数或速度，但不是「编码器为什么要重建」这条主线的必经解释；放进术语地图的「用到再查 / 旁支」。
- **顺读顺序**：先认 `x265_encoder_encode → Encoder::encode → FrameEncoder` 这条外轮廓，再看每个 CTU 的 `Analysis::compressCTU`，最后才看 `Search` 里挑选候选的细节。不要从二十多个源文件按目录名读起。

## 多模态分叉

**不适用**：x265 是单一用途的 HEVC/H.265 视频编码器，不包含文生图 / 文生视频 / 文生音频这样的多项生成能力。HDR10 元数据、IBC/SCC 等是同一编码器里的旁支工具，不是独立模态。因此正文沿一条帧编码主链展开，没有多模态分叉图。

## 专有名词侦查

### 五类分流

- **领域概念**：帧内预测、帧间预测（运动补偿）、残差、变换、量化、重建、参考帧、环路滤波、去块滤波（deblocking）、样本自适应偏移（SAO）、编码树单元（CTU）、熵编码、率失真代价、量化参数（QP）、解码图像缓冲区（DPB）、I/P/B 帧。
- **仓库自造词**：这条主线没有独立的新概念。`recon` 是 reconstruction 的代码缩写，出现在 `m_reconPic`、`m_refReconPicList`、`m_reconRowFlag` 这些标识符里；`rdLevel` 是 x265 的模式决策等级配置。它们按「代码标识符 / 配置项」处理，不包装成新术语。
- **框架通用词**：encoder / decoder、bitstream、thread / worker、frame、pipeline、API、CLI preset。
- **代码标识符**：`x265_encoder_encode`、`Encoder::encode`、`FrameEncoder::compressFrame`、`Analysis::compressCTU`、`Search::encodeResAndCalcRdInterCU`、`Search::residualTransformQuantInter`、`Analysis::encodeResidue`、`FrameFilter::processPostRow`、`m_reconPic`、`m_refReconPicList`、`m_reconRowFlag`、`m_fencPic`、`m_lambda2`、`rdLevel`。它们只作为锚点出现，不替代概念。
- **旁支术语**：lookahead、scene cut、B-adapt、rate control（ABR/CRF/VBV）、WPP 的调度细节、slices、tiles、AQ / cuTree、Pmode、SEA、ME range、weighted prediction、PSNR/SSIM/VMAF、SEI、VUI、HDR10 dynamic metadata、transform skip、IBC/SCC。正文不展开，只进文末术语地图的「用到再查 / 旁支」。

### 最小术语集

| 术语 | 人话解释 | 类比 | 代码锚点 | 不这样会怎样 | 主线必经 |
|---|---|---|---|---|---|
| 预测 | 用当前块周围的已重建像素，或旧重建帧里相似的一块，先猜当前块大概长什么样 | 看同桌写出的上一行，猜自己这一行要写什么 | `Predict::initAdiPattern`、`m_refReconPicList` | 没有预测，就只能把每个像素从头传，码率承受不了 | 是 |
| 残差 | 原图块减去预测块，剩下的差值 | 导航预计走 100 米，实际 112 米，要修正的是那 12 米 | `resiYuv->subtract(...)`（`search.cpp:5152`） | 只传预测没有修正；只传原图又浪费在重复内容上 | 是 |
| 量化 | 按步长把残差的一串数值取整，主动丢掉不划算的细节 | 1234 元的报价按百元取整记成 1200 元，省事但少了 34 元 | `estimateResidualQT()`、`residualTransformQuantInter()` | 全精确保存系数，比特数降不下来；取整后的结果还必须用于重建 | 是 |
| 重建 | 预测块加上解码器也能拿到的、量化后的残差，得到的像素块 | 预报 20°C，加上实际修正 +1°C，留下的 21°C 才是下一轮预报起点 | `reconYuv->addClip(...)`（`search.cpp:5262`） | 拿原图冒充结果，编码器和解码器的像素会越走越远 | 是 |
| 参考帧 | 之前已经完成重建、按规则滤波过、可供当前帧找相似块的整张图 | 下一场只能参考已经批改过的旧卷，不是出题人的标准答案原稿 | `m_refReconPicList`（`frameencoder.cpp:580`） | 拿原图或没滤波的图当参考，和解码器手里的参考画面对不上 | 是 |

### 术语依赖图

```text
      原图 ──┐
             ├─(减)→ 残差 ──→ [变换]* ──→ 量化 ──→ 重建 ──→ [环路滤波]* ──→ 参考帧
      预测 ──┘                                      ↑                          │
        ▲                                            └─ 预测 + 量化后的残差     │
        └──────────── 同帧已重建邻居 / 参考帧 ◀────────────────────────────────┘

  * 后置：不在最小术语集里，到第 6 步才展开
```

### 术语三问

| 术语 | 它解决什么问题？ | 不用它会怎样？ | 出现在主线哪一步？ |
|---|---|---|---|
| 预测 | 不为每个像素重新传一遍信息，用相关性省比特 | 码率退化成接近逐像素传图 | 第 2 步朴素模型；第 5 步读参考 |
| 残差 | 把「猜的」和「实际」的差传过去 | 预测不准时无法修正；直接传原图又浪费 | 第 4 步洞察；第 5 步主链 |
| 变换 | 把残差换到更适合压缩的一组系数上 | 残差的空间分布分散，难以被量化高效压缩 | 第 6 步机制一 |
| 量化 | 用可控的失真换比特数下降 | 系数精度太高，码率降不下来 | 第 6 步机制一 |
| 重建 | 给编码器一份与解码器一致的结果 | 参考状态不一致，误差会跨块、跨帧累积 | 第 4 步洞察；第 5 步第 6 段 |
| 参考帧 | 让帧间预测有共同可查的旧画面 | 只能帧内预测；或编码器/解码器查到不同画面 | 第 2 步；第 5 步第 4 段 |
| 环路滤波 | 在参考图入队前压掉块边界和 ringing 噪声 | 滤波结果不一致会被下一帧当作像素事实，继续传下去 | 第 6 步机制二 |
| 熵编码 | 把选好的模式、运动信息和量化系数写成二进制 | 决定写不出码流；码率也无法按出现概率压缩 | 第 5 步末段 |
| 率失真代价 | 在失真和比特数之间做可调选择 | 只看失真会选太大比特；只看比特会把画面毁掉 | 第 6 步机制三 |

### 只在正文首次出现时解锁的四件套

- **变换**：人话是「把一块残差从像素位置重新表示成一组频率系数，让能量集中到少数位置」；类比是「把一锅混合汤拆成咸、甜、酸各多少，重复的成分更好记」；锚点是 `Search::estimateResidualQT()` 与 `residualTransformQuantInter()`；不用它容易在空间上零散，量化时很难一次压掉大多数系数。
- **熵编码**：人话是「按符号出现概率分配长短不同的码字，把模式、运动信息和系数写成二进制」；类比是「高频词给缩写，低频词给全拼」；锚点是 `Entropy::encodeCTU()`、`FrameEncoder::encodeSlice()`；不用它，就只能用固定长度硬写，码率白白升高。
- **环路滤波**：人话是「在重建帧进入参考表之前，先按规范修掉边界不连续和局部噪声，并让修好的版本成为后续像素事实」；类比是「瓷砖接缝先磨平，下一间再按这面已磨平的墙对齐」；锚点是 `FrameFilter::processRow()`、`processPostRow()`、`deblockCTU()`、`rdoSaoUnitCu()`；如果只让解码器过滤、编码器却拿过滤前的图做预测，两边参考就不同。
- **率失真代价**：人话是「把一种选择造成的失真，加上它写进码流要花的比特成本（按 lambda 折算），取总成本更低者」；类比是「搬家总费用 = 损坏赔偿 + 打包耗材」；锚点是 `RDCost::calcRdCost()` 与 `Search::updateModeCost()`；不这样，要么帧帧追求无损而码率爆表，要么只顾省比特把画面压成马赛克。

## 证据与未核实

- **代码证据**：入口与对象生命周期见 `source/encoder/api.cpp:425`、`:596`，`source/encoder/encoder.cpp:311`、`:1488`，`source/encoder/frameencoder.cpp:112`、`:317`、`:444`、`:1543`、`:1751`；预测读重建图见 `source/encoder/frameencoder.cpp:580`、`source/encoder/search.cpp:2433`、`source/common/predict.cpp:639`；残差与重建见 `source/encoder/search.cpp:5152`、`:5262`、`:5287`，`source/encoder/analysis.cpp:1473`、`:3960`；滤波与就绪标志见 `source/encoder/framefilter.cpp:470`、`:496`、`:670`，等待见 `source/encoder/frameencoder.cpp:1001`；RD 代价见 `source/encoder/rdcost.h:94-105`；默认值见 `source/common/param.cpp:185`、`:248`、`:266-269`。本地的 `source/x265.h` 也有 `bEnableLoopFilter`（`:1586`）、`bEnableSAO`（`:1601`）、`rdLevel`（`:1623`）这些参数定义。
- **外部证据**：ITU-T H.265 建议书页面（<https://www.itu.int/rec/T-REC-H.265>，2026-12-17 查阅）把 H.265 定义为 High efficiency video coding；其第 8.7 节把去块滤波与 SAO 规定为重建过程中的两个 in-loop filter。规范只用来核对概念与顺序；x265 的具体调用和默认值以本仓库源码为准。
- **未核实 / 示意**：文中的 100 / 112 / 1200 等像素算例是为了看清机制而写的单值示意，不是对 x265 某次编码的实测；它们忽略分块变换、取整细节、预测滤波和多通道，结论只用来说明「量化误差为什么必须进入共同参考」。本次只做了源码与规范核对，没有编译运行 x265，不报告任何码率、PSNR 或速度数据。

## 主线困惑候选与选择

| 候选困惑 | 能否感知 | 能贯穿哪些模块 | 反直觉点 | 取舍 |
|---|---|---|---|---|
| **编码器手里有原图，为什么要把自己压坏的画面再解一遍当参考？** | 强：一句话就能问出口 | API → FrameEncoder → Analysis/Search → 预测/量化/重建 → 环路滤波 → 参考帧 → 下一帧 | 编码器居然要先扮演解码器；「越准的参考」反而不是原始画面 | **选定**：主线最长，能自然收束到「共同世界」 |
| CRF 说追求恒定质量，为什么码率还会波动？ | 中：用户能看到码率变化 | RateControl、QP、拍类、AQ、码率模型 | 「质量旋钮」其实拧的是率失真取舍，不是固定画质 | 备选：路线更偏参数与统计，主线核心状态不如重建直观 |
| 为什么 CTU 要切成大小不同的块，不是全用 64×64？ | 中：需要先知道 CTU | Analysis/Search 的递归切分、RD 代价、熵编码 | 大块省头信息，小块省残差，不是越大越省 | 备选：主链太局部，难以覆盖到滤波与参考状态 |
| 多线程编一帧，为什么后排还要等前排滤镜？ | 弱：偏实现细节 | WPP、FrameFilter、m_reconRowFlag | 性能并行仍被语义依赖卡住 | 不选：更适合作为主线中的一个支线，不撑起整篇 |

**选定**：第一条。它用一个可感知的问题把「重建图是共同状态」这个系统级约束钉住，并能从 API 一直回扣到最后一帧的预测。
