# 证据表

基于 libwebp v1.6.0-383-gc3fe5bb6。页面里的每条关于代码的结论都能在下表里找到出处。

| 结论 | 文件 | 行 | 依据 |
|---|---|---|---|
| 布尔编码开销：p=200 时 0 花 0.36 比特、1 花 2.21 比特；6 个问题共 4.02 比特 | src/utils/bit_writer_utils.c | 109-125 | 公式复算 |
| 质量 20 / 50 / 80 对应亮度直流步长 57 / 35 / 20 | src/enc/quant_enc.c | 137-146, 302-312, 390-394 | 公式复算 |
| 质量 74 与 75 的档位同为 26，73 为 27 | src/enc/quant_enc.c | 302-312 | 公式复算 |
| libwebp 共 200 个源文件（另有 56 个平台专用版本并入了对应文件）、1,338 个函数和类型、1,075 条文件依赖、91,203 行代码 | scripts/scan-repo.mjs 扫描 | git ls-files 列出文件，正则提取函数、类型和 #include | 扫描 |
| 「公共接口」层有 7 个源文件、898 行代码 | scripts/scan-repo.mjs 扫描 | 路径前缀 src/webp/ | 扫描 |
| 「工具」层有 39 个源文件、6,207 行代码 | scripts/scan-repo.mjs 扫描 | 路径前缀 src/utils/、sharpyuv/ | 扫描 |
| 「核心运算」层有 24 个源文件、28,815 行代码 | scripts/scan-repo.mjs 扫描 | 路径前缀 src/dsp/ | 扫描 |
| 「编码」层有 28 个源文件、11,619 行代码 | scripts/scan-repo.mjs 扫描 | 路径前缀 src/enc/ | 扫描 |
| 「解码」层有 16 个源文件、6,586 行代码 | scripts/scan-repo.mjs 扫描 | 路径前缀 src/dec/ | 扫描 |
| 「容器格式」层有 8 个源文件、4,129 行代码 | scripts/scan-repo.mjs 扫描 | 路径前缀 src/mux/、src/demux/ | 扫描 |
| 「配套工具」层有 57 个源文件、23,857 行代码 | scripts/scan-repo.mjs 扫描 | 路径前缀 examples/、extras/、imageio/、swig/、.cmake-format.py、PRESUBMIT.py | 扫描 |
| types.h 被 148 个文件依赖，是全仓库被依赖最多的文件 | scripts/scan-repo.mjs 扫描 | importedBy 计数 | 扫描 |
| cwebp 读入图片后调用 WebPEncode | examples/cwebp.c | 1055, 1199 | 源码 |
| WebPEncode 是编码总入口：检查参数，转换颜色，再分析、编码、写出 | src/enc/webp_enc.c | 334-414 | 源码 |
| VP8EncLoop 先统计一遍，再逐个宏块编码 | src/enc/frame_enc.c | 759-794 | 源码 |
| 初始化时按 CPU 支持的指令集替换函数指针 | src/dsp/enc.c | 805-844 | 源码 |
| ARM 平台上判断是否支持 NEON | src/dsp/cpu.c | 216-240 | 源码 |
| 解码总入口 VP8Decode 与逐行解码 ParseFrame | src/dec/vp8_dec.c | 674-744 | 源码 |
| WebPMuxAssemble 拼装出一个 WebP 文件 | src/mux/muxedit.c | 603-658 | 源码 |
| 无损编码入口 VP8LEncodeImage | src/enc/vp8l_enc.c | 1907 | 源码 |
| 一张图最多分成 4 个分段 | src/dec/common_dec.h | 48 | 源码 |
| 帧内预测共四种：DC、V、H、TM | src/dsp/enc.c | 349-356 | 源码 |
| V 预测把上边一行复制 16 遍 | src/dsp/enc.c | 245-254 | 源码 |
| 没有上边时填 127，没有左边时填 129 | src/dsp/enc.c | 249-266 | 源码 |
| 四种预测逐一重建，按失真和比特成本打分，留分数最低的 | src/enc/quant_enc.c | 982-1029 | 源码 |
| QUANTDIV 是量化中唯一丢数据的一行（源码注释原话） | src/enc/vp8i_enc.h | 115-121 | 源码 |
| 编码前先把图片从 RGB 转为 YUV 的入口函数 | src/enc/picture_csp_enc.c | 323 | 源码 |
| quality 换算为档位的公式 | src/enc/quant_enc.c | 302-312, 390-394 | 源码 |
| 档位查表得到步长；零头区间 zthresh 的定义 | src/enc/quant_enc.c | 185-196, 226-227 | 源码 |
| 量化用乘法与移位代替除法 | src/dsp/enc.c | 685-702 | 源码 |
| VP8PutBit：按概率切分 range，过短时左移并输出 | src/utils/bit_writer_utils.c | 109-125 | 源码 |
| 概率由上一遍编码的统计得出 | src/enc/frame_enc.c | 134-139 | 源码 |
| 预测模式用两个布尔问题写入码流 | src/enc/tree_enc.c | 262-268 | 源码 |
| 测试图 6016×6016：PNG 47,126,615 字节；无损 WebP 31,394,246 字节；质量 75 有损 WebP 279,772 字节；质量 20 为 173,564 字节，质量 80 为 341,042 字节 | cwebp 1.6.0 实测 | lossless / -q 75 -print_psnr / -q 20 / -q 80 | 实测 |
| 质量 75 压测试图时 cwebp 报告 4 个区域的量化档位为 36、36、31、25 | cwebp 1.6.0 实测 | -q 75 -print_psnr 输出的 quantizer 一行 | 实测 |
| 质量 74 与 75 压出的文件 md5 相同 | cwebp 1.6.0 实测 | md5 均为 12885cf47817ad96f251e0f96b3bf5f2 | 实测 |
