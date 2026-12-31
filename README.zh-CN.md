# RTK 定位日志检查工具

[![自动测试](https://github.com/wzczi52/rtk-log-check/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/wzczi52/rtk-log-check/actions/workflows/test.yml) · [English](README.md) · [版本记录](CHANGELOG.md) · [MIT 许可证](LICENSE)

**接收机在哪一行丢失固定解？多久恢复？** 将 NMEA 日志拖进离线页面即可查看。也可以在命令行批量处理。报告保留原始行号，省略坐标、原始语句、文件名和绝对时间。

**[下载单文件离线版](https://github.com/wzczi52/rtk-log-check/releases/latest/download/rtk-log-check.html)** · [版本说明与校验文件](https://github.com/wzczi52/rtk-log-check/releases/latest) · [模拟日志](examples/demo.nmea) · [反馈问题](https://github.com/wzczi52/rtk-log-check/issues/new/choose)

![离线页面展示模拟日志的两次固定解丢失、恢复行号与恢复用时](docs/dashboard.zh-CN.png)

## 用模拟日志看一次完整排查

1. 在 GitHub 打开 [rtk-log-check.html](rtk-log-check.html)，点击 **Download raw file** 保存文件，用新版浏览器双击打开。不用注册、联网或安装软件。
2. 查看“固定解恢复”。示例在第 53 行丢失固定解，第 59 行恢复，用了 6 秒。第二次丢失发生在第 96 行，第 106 行恢复，用了 8 秒。第 96 行之前还有 6 秒的采样空白，工具不会把它算进恢复用时。
3. 导入单台接收机的 UTF-8 文本日志，或选择“粘贴文本”。在状态图上悬停、轻触或用方向键查看原始行号。横轴按记录顺序排列。
4. 根据设备输出频率调整阈值。JSON 包含汇总、恢复区间和问题明细，CSV 包含问题明细。选择“清除并查看示例”可移除当前输入。

如果记录结束时仍未恢复，或者恢复过程中出现时间重复、倒退、采样中断或 GGA 损坏，表格会说明原因并将时长留空。首次获得固定解前的等待时间不计为丢失。

## 命令行

使用 Node.js 22 或更高版本，在项目根目录运行。命令行工具和核心测试均不依赖第三方包。

```sh
node cli.js examples/demo.nmea
node cli.js --gap 2 --age 5 --hdop 2 --json examples/demo.nmea > report.json
node cli.js --csv-all examples/demo.nmea > findings.csv
node cli.js --strict examples/demo.nmea
```

用 `-` 代替文件名可以从标准输入读取。退出码 **0** 表示有可解析的 GGA，严格模式发现问题时返回 **1**，参数错误、读取失败或没有可用的 GGA 时返回 **2**。模拟日志在严格模式下应返回 1。

| 输出方式 | 内容 |
| --- | --- |
| 默认文本 | 各类问题数量、首末行号、恢复次数、最长可测恢复用时 |
| `--json` | 全量统计、每类问题的首末行号、前 500 条问题、前 500 段恢复记录，最多 240 个图表分组 |
| `--csv` | 前 500 条问题，列为 `line,code,value` |
| `--csv-all` | 按相同列名流式导出所有问题。使用结果前先检查退出码。 |

[报告字段与复现示例](docs/report.md)给出了程序接入方法、计时规则和隐私边界。

## 如何理解结果

| 检查项 | 计算方式 |
| --- | --- |
| 固定解占比 | 质量码 4 的条数除以所有通过解析的 GGA 条数，分母包含质量码 0。质量码 5 表示浮点解，0 表示无定位，其他单数字质量码归入其他解。 |
| 时间连续性 | 对相邻有效 GGA 的 UTC 时间进行比较，标出重复、倒退和超过 2 秒的间隔。时间倒退超过 12 小时按跨午夜处理。 |
| 差分龄期与 HDOP | 默认在差分龄期大于 5 秒或 HDOP 大于 2 时提示，留空按未知处理。三个阈值都可调整。 |
| RMC 与 GST | 单独统计 RMC 的 V 状态。GST 取经纬度误差标准差平方和的平方根，单位为米，显示全程最大值。 |

每个文件只放一台接收机的连续日志。工具检查校验和与部分字段。质量码的含义可能因设备设置而异，请对照接收机手册。仅凭固定解状态或接收机估算值无法证明实际测量精度。

## 参与开发

```sh
node scripts/build.js
node --test
```

[贡献指南](CONTRIBUTING.md)介绍浏览器测试、界面截图和隐私检查。请使用模拟数据反馈问题，不要上传真实作业日志。

主要维护者 [@wzczi52](https://github.com/wzczi52)。
