# RTK Log Check

[![Test and rebuild](https://github.com/wzczi52/rtk-log-check/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/wzczi52/rtk-log-check/actions/workflows/test.yml) · [中文说明](README.zh-CN.md) · [Changes](CHANGELOG.md) · [MIT](LICENSE)

**Where did the receiver lose its fixed solution, and how long did it take to recover?** Check NMEA logs in one offline HTML file or use the same analyzer in a terminal. Reports include source line numbers and omit coordinates, raw sentences, filenames and absolute timestamps.

**[Download the offline checker](https://github.com/wzczi52/rtk-log-check/releases/latest/download/rtk-log-check.html)** · [Release notes and checksum](https://github.com/wzczi52/rtk-log-check/releases/latest) · [Synthetic log](examples/demo.nmea) · [Report a problem](https://github.com/wzczi52/rtk-log-check/issues/new/choose)

![Offline dashboard with two observed losses and the lines where fixed positioning returned](docs/dashboard.png)

## Diagnose a recording

1. Save [rtk-log-check.html](rtk-log-check.html) with **Download raw file**. Open it locally in a recent browser and select **EN** for English. The saved page works offline without an account, server or installation.
2. The example opens automatically. Under **Fix recovery**, lines 53–59 show six seconds to regain a fixed solution. At line 96 there is a six-second gap **before** the loss. The receiver next reports a fixed solution at line 106, eight seconds after the first non-fixed sample. Counting the preceding gap would give a misleading 14 seconds.
3. Drop a UTF-8 text file from one receiver or choose **Paste text**. Move over the chart, tap it or use the arrow keys to find the source lines. The horizontal axis follows sample order.
4. Set thresholds for your logging rate. Export **JSON** for a summary and recovery episodes or **CSV** for a list of findings. **Clear and load demo** releases the current input.

A blank recovery duration means the log ended before the next fixed sample, a timestamp repeated or went backwards, a gap exceeded the selected threshold, or a GGA record was damaged. The table explains which condition was observed. Initial acquisition is excluded.

## Command line

Use Node.js 22+ from the repository root. The CLI and core tests have no third-party runtime dependencies.

```sh
node cli.js examples/demo.nmea
node cli.js --gap 2 --age 5 --hdop 2 --json examples/demo.nmea > report.json
node cli.js --csv-all examples/demo.nmea > findings.csv
node cli.js --strict examples/demo.nmea
```

Pass `-` for standard input. Exit codes are **0** for usable GGA input, **1** for findings in strict mode and **2** for invalid arguments, a read error or no usable GGA. The example intentionally exits with 1 in strict mode.

| Output | What is retained |
| --- | --- |
| Text | Totals, first and last source line for each finding type, recovery counts and longest measurable recovery |
| `--json` | Full counts, per-code ranges, first 500 findings, first 500 loss episodes, up to 240 chart buckets |
| `--csv` | First 500 findings in the original `line,code,value` format |
| `--csv-all` | Every finding, streamed with the same columns. Check the exit code before using redirected output. |

See the [report fields and reproducible examples](docs/report.md) for a small integration recipe, timing rules and privacy limits.

## Interpretation

| Source | What is checked |
| --- | --- |
| GGA | Quality 4 counts as fixed, 5 as float, 0 as no fix. Other one-digit codes are grouped together. Fixed share includes every accepted GGA in its denominator. |
| UTC | Consecutive GGA samples are checked for reversed or repeated time and intervals over 2 seconds. A backward jump greater than 12 hours is treated as midnight. |
| Corrections | The defaults flag correction age above 5 seconds or HDOP above 2. Empty fields remain unknown. All three thresholds are adjustable. |
| RMC / GST | RMC void status is counted separately. GST shows the maximum root-sum-square of latitude and longitude standard deviations in metres. |

Use one continuous log per receiver. The parser checks selected fields of GGA, RMC and GST with valid checksums. Receiver settings can change quality code meanings. Confirm the mapping in your receiver manual. Fix status and receiver estimates alone cannot establish survey accuracy.

## Development

```sh
node scripts/build.js
node --test
```

The build combines [the analyzer](src/analyzer.js), [browser UI](web/) and [synthetic fixture](scripts/demo.js). See [CONTRIBUTING.md](CONTRIBUTING.md) for offline browser tests, screenshot generation and a privacy checklist. Please use synthetic data in issues and pull requests.

Maintained by [@wzczi52](https://github.com/wzczi52).
