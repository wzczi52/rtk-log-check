# Changelog

## 0.2.0 · 2026-12-31

### Fix recovery and long logs

- Pair each observed loss of a quality-4 solution with the next fixed sample. Show original lines, sample count and elapsed seconds. Open or interrupted intervals have no estimated duration.
- Preserve first and last lines per finding type, even after the first 500 findings. Use `--csv-all` to stream every event. The existing `--csv` limit and columns are unchanged.
- Inspect source lines with the keyboard, pointer or touch. Cancel a file import without losing the previous report. Export is disabled while reading.
- Add offline browser tests that compare both export formats to the CLI analyzer and check small screens. Expand coverage for midnight, damaged records, interrupted recovery and late findings.

**中文**　新增固定解丢失与恢复区间。遇到断采、时间异常或记录损坏时保留行号并说明原因。大日志可查看每类问题的首末行号，使用 `--csv-all` 导出全部问题。支持取消导入、键盘和触屏查看原始行号。

[Timing rules and JSON example](docs/report.md) · [Changes since 0.1.0](https://github.com/wzczi52/rtk-log-check/compare/6d4fd3cb8058de44bff3cc9750ddd80ac6eff3cb...v0.2.0)

## 0.1.0 · 2026-12-31

[Initial public commit](https://github.com/wzczi52/rtk-log-check/commit/6d4fd3cb8058de44bff3cc9750ddd80ac6eff3cb)

- Offline Chinese and English dashboard, Node.js CLI, synthetic NMEA log and shared GGA/RMC/GST checks.
- JSON summaries and CSV findings without raw sentences or coordinates.
