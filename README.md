# RTK Log Check

**Find where an RTK receiver lost its fixed solution without sharing a field log.** Open a single offline HTML file or run the same checks from a Node.js terminal. The interface supports Chinese and English.

[中文使用说明](README.zh-CN.md) · [Download the offline tool](https://github.com/wzczi52/rtk-log-check/raw/refs/heads/main/rtk-log-check.html) · [Synthetic log](examples/demo.nmea) · [MIT](LICENSE)

## Try a two-minute session

1. Save [rtk-log-check.html](rtk-log-check.html) using GitHub’s **Download raw file** control. If a browser displays source code, save the file with its original `.html` extension.
2. Open the saved file in a recent browser. No server, sign-in, package installation or network connection is needed. Choose **EN** for English.
3. The default example is synthetic. Filter by **Timing** to find a six-second gap at line 96. At the same line the solution changes from fixed to no fix. The damaged sentence at line 81 is separately reported and excluded.
4. Drop a single UTF-8 text file onto the page, or choose **Paste text**. Adjust thresholds, then export a JSON report or CSV findings. **Clear and load demo** releases the current input.

The example contains 145 lines and 120 accepted GGA records. It yields 97 fixed, 16 float, 4 other and 3 without a fix, with two transitions out of fixed. The dashboard shows 80.8% fixed. Eight findings are expected at the default thresholds.

## Command line

Use Node.js 22+ with no third-party dependencies. Run from the repository root.

```sh
node cli.js examples/demo.nmea
node cli.js --json --gap 2 --age 5 --hdop 2 examples/demo.nmea > report.json
node cli.js --csv examples/demo.nmea > findings.csv
node cli.js --strict examples/demo.nmea
node cli.js --help
```

Use `-` instead of a path for standard input. The CLI exits with 0 for usable GGA input, 1 for findings in strict mode, and 2 for invalid arguments, read failure or no usable GGA. The example intentionally returns 1 in strict mode.

## What the numbers mean

| Input | Checks and interpretation |
| --- | --- |
| GGA | Fixed share is quality 4 divided by all accepted GGA sentences, including quality 0. Quality 5 is float, 0 is no fix and other one-digit values are grouped separately. A loss is a transition from 4 to a different quality. |
| Timing | Positive intervals between adjacent accepted GGA records, repeated UTC, reversed UTC and gaps over 2 seconds. The plot follows record order. Each bucket retains counts by quality. |
| Corrections | Age over 5 seconds or HDOP over 2 triggers a finding. Missing values remain unknown. The three defaults are adjustable and serve as starting points. |
| RMC | Checks UTC, status and active coordinates. Void status is reported separately. RMC does not change the GGA denominator. |
| GST | Reports the maximum root-sum-square of latitude and longitude error standard deviations in metres. This receiver estimate cannot establish real-world accuracy. |

### Scope and limits

- Use one receiver per file. Standard two-letter talker IDs, line prefixes, adjacent sentences and CR/LF/CRLF are supported. Each recognized sentence needs an XOR checksum with exactly two hex digits. Trailing non-whitespace text after the checksum is rejected.
- GGA requires fields through HDOP. Optional satellite count, HDOP and correction age are checked when present. Quality 0 may lack coordinates. This tool checks selected fields, not every NMEA field or vendor-specific extension.
- UTC accepts up to six fractional digits. A backward jump greater than 12 hours is treated as midnight. Absolute dates, leap seconds, multi-day gaps and merged receiver streams are not reconstructed. Split sessions when that assumption does not hold.
- Receiver quality codes and correction fields can vary by configuration. Confirm the mapping for your device. A fixed solution alone does not certify survey accuracy or compliance.
- Input files are read in chunks. Lines longer than 65,536 UTF-16 code units are skipped and flagged. The JSON summary counts all findings, with up to 500 details and 240 plot buckets. CSV contains the first 500 findings. `NO_GGA` and `NO_FIXED` are session-wide findings emitted at end of input.
- The app makes no network requests. Reports omit coordinates, filenames, absolute timestamps and raw sentences. Counts, line numbers, intervals and quality statistics can still reveal operational patterns. Review reports before sharing.

## Development

```sh
node scripts/build.js
node --test
```

The build bundles [the shared analyzer](src/analyzer.js), the [browser UI](web/) and a deterministic [synthetic session](scripts/demo.js). Edit the sources and rebuild before committing. See [CONTRIBUTING.md](CONTRIBUTING.md) for a test workflow and bug-report checklist.

Field interpretation follows the receiver documentation for [GGA](https://docs.novatel.com/OEM7/Content/Logs/GPGGA.htm), [GST](https://docs.novatel.com/OEM7/Content/Logs/GPGST.htm), [RMC](https://receiverhelp.trimble.com/alloy-gnss/en-us/nmea0183-messages-rmc.html) and [NMEA checksums](https://receiverhelp.trimble.com/alloy-gnss/en-us/NMEA-0183messages_MessageOverview.html).

Maintained by [@wzczi52](https://github.com/wzczi52). Released under the [MIT License](LICENSE).
