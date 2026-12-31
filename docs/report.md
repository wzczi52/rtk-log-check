# Reading a report / 报告字段

The CLI and browser use the same analyzer. All line numbers are one-based physical lines. Adjacent sentences can share a line. Plot buckets refer to **accepted GGA samples** by ordinal number, with `line` and `lastLine` pointing back to the input.

行号从 1 开始，一行内可以有多条语句。图表横轴按通过解析的 GGA 样本排序。图表分组中的 `line` 和 `lastLine` 是该组首末样本在源文件中的行号。

## Reproduce the second loss / 复现第二次丢失

Run from the project root using Node.js 22 or later.

```js
const fs = require('node:fs');
const { analyze } = require('./src/analyzer.js');
const input = fs.readFileSync('examples/demo.nmea', 'utf8');
const report = analyze(input, { gap: 2, age: 5, hdop: 2 });
console.log(report.recovery.episodes[1]);
```

```json
{
  "lostLine": 96,
  "recoveredLine": 106,
  "samples": 8,
  "seconds": 8,
  "reason": null,
  "gapBeforeLoss": true
}
```

The loss is first visible at line 96, after a gap. Line 106 is the first observed return to quality 4. The eight intervening non-fixed samples include the loss sample and exclude the recovered sample. The six seconds **before** line 96 do not enter the calculation. The actual receiver state between samples is unknown.

第 96 行前有 6 秒采样空白。恢复计时从第 96 行开始，至第 106 行结束。共 8 条非固定解样本，包含第 96 行，不含第 106 行。记录只能说明采样时刻的状态。

| `reason` | Meaning | 含义 |
| --- | --- | --- |
| `null` | Duration available | 可用相邻样本计算恢复用时 |
| `open` | No later fixed sample | 输入结束时仍未观察到恢复 |
| `gap` | Interval above the configured gap threshold during recovery | 恢复期间采样间隔超限 |
| `order` | Duplicate or reversed timestamp during recovery | 恢复期间时间戳重复或倒退 |
| `missing` | Rejected GGA or skipped oversized line during recovery | 恢复期间 GGA 损坏或有超长行被跳过 |

An open episode takes precedence until a fixed sample returns. A closed episode records the first timing interruption encountered. Only timed episodes contribute to `recovery.longestSeconds`. If none can be measured it is `null`. Duration uses UTC differences with microsecond resolution. Increasing the gap threshold can change which intervals qualify. It cannot reconstruct missing measurements.

未恢复时优先显示 `open`。恢复后若期间数据不连续，则记录首个中断原因。没有可计时的区间时，最长恢复用时为 `null`。调整阈值会改变可计时的区间，无法补回缺失观测。

## Large files / 长日志

- `issueCounts` covers the complete input. `issueRanges[code]` stores the first and last line for that code. For instance, `FIX_LOST` in the demo spans lines 53 and 96. These are two events, not a continuous outage.
- `issues` and `recovery.episodes` each have an independent 500-row limit. Check `truncated` and `recovery.truncated`. Counts, the longest timed recovery, and `openFromLine` remain available beyond the cap.
- `node cli.js --csv-all input.nmea > findings.csv` streams all findings. The CSV describes events. Recovery intervals are kept in JSON only. `NO_FIXED` and `NO_GGA` are session-wide findings issued at the final input line, or line 0 for an empty input.
- Stream large inputs with `stream(options)`, call `.write(text)` for each UTF-8 decoded chunk, then call `.finish()` once. Optional `onIssue(item)` receives each finding, including those beyond the cap.

问题统计、首末行号、最长可测恢复用时和末尾未恢复的起点覆盖全文。问题明细和恢复区间各自最多保留 500 条。使用 `--csv-all` 导出全部问题。CSV 中的每一行代表一项问题，恢复区间请查看 JSON。

## Input contract and privacy / 输入约束与隐私

- One receiver per session, UTC with up to six decimal places, CR/LF/CRLF line endings. A backward jump exceeding 12 hours is treated as midnight. Split multi-day gaps, concatenated sessions and streams with clock resets before analysis. Leap seconds are unsupported.
- A recognized sentence needs a two-letter talker ID and two hexadecimal XOR checksum digits. Prefixes and adjacent sentences are accepted. Non-whitespace text after the checksum rejects that sentence. Fields through HDOP are required for GGA. Quality 0 may omit coordinates. Lines above 65,536 UTF-16 code units are skipped and flagged.
- Review reports before sharing. Counts, intervals, line numbers and thresholds may reveal operational patterns even when coordinates and original timestamps are omitted. Avoid posting real receiver recordings to issues or pull requests.

每份日志只包含一台设备的一段连续记录。程序按超过 12 小时的时间倒退判断跨午夜，无法还原多日缺口、闰秒和时钟重置。GGA 至少要有到 HDOP 的字段。质量码为 0 时允许坐标为空。请检查校验和与行尾附加文字。报告仍可能反映作业规律，分享前请检查。

### Receiver references

[NovAtel GGA](https://docs.novatel.com/OEM7/Content/Logs/GPGGA.htm) · [NovAtel GST](https://docs.novatel.com/OEM7/Content/Logs/GPGST.htm) · [Trimble RMC](https://receiverhelp.trimble.com/alloy-gnss/en-us/nmea0183-messages-rmc.html) · [Trimble NMEA checksum](https://receiverhelp.trimble.com/alloy-gnss/en-us/NMEA-0183messages_MessageOverview.html)
