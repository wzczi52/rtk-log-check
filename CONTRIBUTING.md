# Contributing

Issues and pull requests are welcome in English or Chinese. Please use **synthetic input only**. Never post field logs, precise locations, names, serial numbers, account information, server addresses or credentials.

## Reproduce a problem

1. Include the version, browser or Node.js version, expected behavior and actual finding code.
2. Describe the talker and sentence type. Use invented values in a minimal example. Run this command at the repository root to generate a valid synthetic sentence.

```sh
node -e "const c=require('./src/analyzer.js');const s='GNGGA,120000,0100.000,N,00200.000,E,4,15,0.8,10,M,0,M,1,';console.log(String.fromCharCode(36)+s+'*'+c.checksum(s))"
```

3. Add a small regression test under `test/`. Changes to shared checks belong in `src/analyzer.js`. Keep labels in both languages in `web/labels.js`.
4. Run `node scripts/build.js` and `node --test` on Node.js 22 or newer. Include any changed generated files in your pull request. Confirm the demo works offline and reports still omit raw input.

## Browser checks

Only end-to-end tests use Playwright. The viewer, CLI and core tests run without it.

```sh
npm ci --ignore-scripts
npx --no-install playwright install chromium
npm run test:browser
```

The test opens a fresh offline context against the built HTML. It verifies the demo, keyboard navigation, thresholds, cancelled imports, report parity, a multi-chunk file, mobile widths and absence of HTTP requests. Run `npm run test:browser -- --screenshots` to refresh both README images from the synthetic session. Use a machine with Chinese fonts for the Chinese screenshot. On systems with Chrome installed, you can set `RTK_BROWSER_CHANNEL=chrome` in your shell and skip the Chromium download.

## Release checks

Review the generated diff and the [report contract](docs/report.md). Keep the analyzer, package, lockfile and changelog versions aligned. Rebuild from a clean checkout, run both test suites and verify the published HTML against its SHA-256 checksum. Do not publish real logs in issues or build artifacts.

## 中文

欢迎用中文提问或提交改动。请使用虚构数据复现问题，说明工具版本、运行环境、预期结果、实际结果和问题代码。不要附上真实坐标、作业日志、账号、设备序列号或服务地址。修改源码后请重新生成离线页面并运行测试。

页面改动还请按上面的命令运行离线浏览器测试。若本机已经安装 Chrome，可以在 PowerShell 设置 `$env:RTK_BROWSER_CHANNEL='chrome'`，跳过 Chromium 下载。截图只使用内置模拟日志。
