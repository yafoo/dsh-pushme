import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'

import {
  ConfigError,
  ConfigStore,
  DEFAULT_ENDPOINT,
  DEFAULT_GROUP,
  MAX_GROUP_LENGTH,
  applyConfigPatch,
  configPath,
  defaultConfig,
  legacyConfigPath,
  normalizeEndpoint,
  normalizeGroup,
  publicConfig,
  pushUrl,
} from '../lib/config.js'
import { normalizeBalance } from '../lib/engine.js'
import {
  addDecimals,
  buildBalanceMessage,
  buildNotification,
  buildTokenMessage,
  cleanDetail,
  formatMoney,
  formatTokens,
  shortSession,
  tokenMillions,
} from '../lib/format.js'

test('defaults: official endpoint, empty key, safe notification and data choices', () => {
  const config = defaultConfig()
  assert.equal(config.endpoint, '')
  assert.equal(config.pushKey, '')
  assert.equal(config.enabled, true)
  assert.equal(pushUrl(config.endpoint), 'https://push.i-i.me')
  assert.equal(pushUrl(''), DEFAULT_ENDPOINT)
  assert.equal(config.group, DEFAULT_GROUP)
  assert.equal(config.group, 'DSH')
  assert.deepEqual(
    Object.entries(config.notifications).filter(([, on]) => on).map(([name]) => name).sort(),
    ['approval', 'blocked', 'completed', 'failed', 'maxTokens', 'question'].sort(),
  )
  assert.equal(config.data.tokens.enabled, true)
  assert.equal(config.data.balance.enabled, true)
  assert.equal(config.data.tokens.chartType, 'line')
  assert.equal(config.data.balance.chartType, 'line')
  assert.deepEqual(config.data.summary, { enabled: true, intervalSec: 60, format: 'chart', chartType: 'bar' })
  assert.equal(config.notificationType, 'text')
})

test('endpoint normalization keeps a self-hosted prefix and rejects unsafe URLs', () => {
  assert.equal(normalizeEndpoint('  push.example.test/base/  '), 'http://push.example.test/base')
  assert.equal(normalizeEndpoint('https://push.example.test:8443/prefix/'), 'https://push.example.test:8443/prefix')
  assert.equal(normalizeEndpoint(''), '')
  for (const bad of ['ftp://example.test', 'https://user:pass@example.test', 'https://example.test/?a=1', 'https://example.test/#x', 'https://example.test/a b']) {
    assert.throws(() => normalizeEndpoint(bad), ConfigError, bad)
  }
})

test('patch validation: empty key preserves, explicit clear removes, key is never returned', () => {
  const secret = 'secret-value-1234'
  const saved = applyConfigPatch(defaultConfig(), {
    pushKey: secret,
    endpoint: 'push.example.test/base/',
    notifications: { started: true, toolFailed: true },
    data: {
      tokens: { intervalSec: 15, points: 7, format: 'echarts' },
      balance: { enabled: false, intervalSec: 45, points: 4, format: 'svg' },
    },
  })
  assert.equal(saved.pushKey, secret)
  assert.equal(saved.endpoint, 'http://push.example.test/base')
  assert.equal(saved.notifications.started, true)
  assert.equal(saved.notifications.completed, true)
  assert.equal(saved.data.tokens.intervalSec, 15)
  assert.equal(saved.data.balance.enabled, false)

  const unchanged = applyConfigPatch(saved, { pushKey: '   ' })
  assert.equal(unchanged.pushKey, secret)
  const cleared = applyConfigPatch(saved, { pushKey: '', clearKey: true })
  assert.equal(cleared.pushKey, '')

  const pub = publicConfig(saved)
  assert.equal(pub.pushKeySet, true)
  assert.equal('pushKey' in pub, false)
  assert.equal('pushKeyHint' in pub, false)
  assert.equal(JSON.stringify(pub).includes(secret), false)
  assert.equal(JSON.stringify(pub).includes('1234'), false)
  assert.equal(publicConfig(cleared).pushKeySet, false)
  assert.equal(pub.group, 'DSH')

  assert.throws(() => applyConfigPatch(saved, { pushKey: 'new', clearKey: true }), ConfigError)
  assert.throws(() => applyConfigPatch(saved, { pushKey: 'bad\nkey' }), ConfigError)
  assert.throws(() => applyConfigPatch(saved, { enabled: 'yes' }), ConfigError)
})

test('PushMe group defaults to DSH, trims valid names and keeps an explicit empty value', () => {
  assert.equal(normalizeGroup('  运营  '), '运营')
  assert.equal(normalizeGroup(''), '')
  assert.equal(normalizeGroup('a'.repeat(MAX_GROUP_LENGTH)), 'a'.repeat(MAX_GROUP_LENGTH))
  const custom = applyConfigPatch(defaultConfig(), { group: '  运营  ' })
  assert.equal(custom.group, '运营')
  assert.equal(publicConfig(custom).group, '运营')
  assert.equal(applyConfigPatch(custom, {}).group, '运营')
  assert.equal(applyConfigPatch(custom, { group: '' }).group, '')
  // A config saved before groups existed picks up the new default.
  const legacy = defaultConfig()
  delete legacy.group
  assert.equal(applyConfigPatch(legacy, {}).group, 'DSH')
  for (const bad of ['bad[group', 'bad]group', 'bad!group', 'bad\ngroup', 'a'.repeat(MAX_GROUP_LENGTH + 1), 7, null]) {
    assert.throws(() => normalizeGroup(bad), ConfigError, String(bad))
  }
  for (const bad of ['bad[group', 'bad]group', 'bad!group']) {
    assert.throws(() => applyConfigPatch(defaultConfig(), { group: bad }), ConfigError, bad)
  }
})

test('patch validation enforces update-frequency, points and format limits', () => {
  const config = defaultConfig()
  for (const bad of [
    { data: { tokens: { intervalSec: 9 } } },
    { data: { tokens: { intervalSec: 3601 } } },
    { data: { tokens: { intervalSec: 10.5 } } },
    { data: { balance: { intervalSec: 29 } } },
    { data: { balance: { points: 1 } } },
    { data: { tokens: { points: 61 } } },
    { data: { tokens: { format: 'html' } } },
    { data: { tokens: { chartType: 'scatter' } } },
    { data: { summary: { intervalSec: 59 } } },
    { data: { summary: { intervalSec: 86401 } } },
    { data: { summary: { enabled: 'yes' } } },
    { data: { summary: { format: 'html' } } },
    { data: { balance: { chartType: 'radar' } } },
    { data: { summary: { chartType: 'donut' } } },
    { notificationType: 'html' },
    { notifications: { approval: 1 } },
    { notifications: { unknown: true } },
  ]) {
    // Unknown notification keys are dropped rather than persisted.
    if (bad.notifications?.unknown) {
      assert.equal('unknown' in applyConfigPatch(config, bad).notifications, false)
      continue
    }
    assert.throws(() => applyConfigPatch(config, bad), ConfigError, JSON.stringify(bad))
  }
  const edge = applyConfigPatch(config, {
    data: {
      tokens: { intervalSec: 10, points: 2 },
      balance: { intervalSec: 30, points: 60 },
      summary: { enabled: false, intervalSec: 60 },
    },
  })
  assert.equal(edge.data.tokens.intervalSec, 10)
  assert.equal(edge.data.balance.points, 60)
  assert.deepEqual(edge.data.summary, { enabled: false, intervalSec: 60, format: 'chart', chartType: 'bar' })
})

test('config location follows DSH_HOME and the store survives a save/load round trip', async () => {
  assert.equal(configPath({ DSH_HOME: 'C:\\custom-dsh' }, 'C:\\home'), join('C:\\custom-dsh', 'pushme', 'config.json'))
  assert.equal(configPath({}, join('C:', 'home')), join(join('C:', 'home'), '.dsh', 'pushme', 'config.json'))
  assert.equal(legacyConfigPath({ DSH_HOME: 'C:\\custom-dsh' }, 'C:\\home'), join('C:\\custom-dsh', 'pushme-notify', 'config.json'))
  assert.equal(legacyConfigPath({}, join('C:', 'home')), join(join('C:', 'home'), '.dsh', 'pushme-notify', 'config.json'))
  const directory = await mkdtemp(join(tmpdir(), 'dsh-pushme-test-'))
  try {
    const file = join(directory, 'nested', 'config.json')
    const store = new ConfigStore(file)
    assert.equal((await store.load()).pushKey, '')
    const next = applyConfigPatch(store.get(), { pushKey: 'persisted-key', endpoint: 'https://push.example.test' })
    await store.save(next)
    const reloaded = new ConfigStore(file)
    assert.equal((await reloaded.load()).pushKey, 'persisted-key')
    assert.equal(JSON.parse(await readFile(file, 'utf8')).endpoint, 'https://push.example.test')

    const oldDefaults = applyConfigPatch(defaultConfig(), { pushKey: 'old-default-key' })
    delete oldDefaults.configVersion
    oldDefaults.data.summary.intervalSec = 3600
    await writeFile(file, JSON.stringify(oldDefaults), 'utf8')
    const upgraded = new ConfigStore(file)
    const upgradedConfig = await upgraded.load()
    assert.equal(upgradedConfig.data.summary.intervalSec, 60)
    assert.equal(upgradedConfig.pushKey, 'old-default-key')
    assert.equal(JSON.parse(await readFile(file, 'utf8')).configVersion, 2)
    assert.equal(JSON.parse(await readFile(file, 'utf8')).data.summary.intervalSec, 60)

    await upgraded.save({ ...upgradedConfig, data: { ...upgradedConfig.data, summary: { enabled: true, intervalSec: 3600 } } })
    const explicitHour = new ConfigStore(file)
    assert.equal((await explicitHour.load()).data.summary.intervalSec, 3600, 'an explicit choice after the upgrade is preserved')

    await writeFile(file, '{ not-json', 'utf8')
    const broken = new ConfigStore(file)
    assert.equal((await broken.load()).pushKey, '')
    assert.match(broken.loadWarning, /Could not read|invalid/)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('settings migrate from the legacy package directory without replacing newer settings', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-pushme-migrate-'))
  try {
    const current = join(directory, 'pushme', 'config.json')
    const legacy = join(directory, 'pushme-notify', 'config.json')
    await mkdir(dirname(legacy), { recursive: true })
    const oldConfig = applyConfigPatch(defaultConfig(), {
      pushKey: 'legacy-key',
      endpoint: 'https://legacy.example.test',
    })
    await writeFile(legacy, JSON.stringify(oldConfig), { encoding: 'utf8', mode: 0o600 })

    const migrating = new ConfigStore(current, legacy)
    const loaded = await migrating.load()
    assert.equal(loaded.pushKey, 'legacy-key')
    assert.equal(loaded.endpoint, 'https://legacy.example.test')
    assert.equal(migrating.migratedFrom, legacy)
    assert.equal(migrating.loadWarning, null)
    assert.equal(JSON.parse(await readFile(current, 'utf8')).pushKey, 'legacy-key')
    await assert.rejects(readFile(legacy, 'utf8'), { code: 'ENOENT' })

    const reloaded = new ConfigStore(current, legacy)
    assert.equal((await reloaded.load()).pushKey, 'legacy-key')
    assert.equal(reloaded.migratedFrom, null)

    await mkdir(dirname(legacy), { recursive: true })
    await writeFile(legacy, JSON.stringify({ ...oldConfig, pushKey: 'stale-key' }), 'utf8')
    const preferred = new ConfigStore(current, legacy)
    assert.equal((await preferred.load()).pushKey, 'legacy-key')
    assert.equal(preferred.migratedFrom, null)
    assert.equal(JSON.parse(await readFile(legacy, 'utf8')).pushKey, 'stale-key')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('format helpers bound untrusted text and add money without float rounding', () => {
  assert.equal(cleanDetail(' a\n\tb\u0000c ', 100), 'a b c')
  assert.equal(cleanDetail('abcdefghij', 6), 'abcde…')
  assert.equal(shortSession('1234567890abcdef'), '12345678')
  assert.equal(addDecimals(['0.10', '0.20']), '0.30')
  assert.equal(addDecimals(['1.005', '2.1']), '3.105')
  assert.equal(addDecimals(['-1.20', '0.20']), '-1.00')
  assert.equal(addDecimals(['bad']), '0.00')
})

test('all native notification nodes have bounded text and markdown forms', () => {
  const cases = [
    ['approval', { tool: 'shell\nrm', reason: 'confirm', sessionId: 'session-1234567890' }],
    ['question', { sessionId: 'session-1234567890' }],
    ['started', { sessionId: 'session-1234567890' }],
    ['completed', { sessionId: 'session-1234567890' }],
    ['failed', { error: 'boom\nsecret details', sessionId: 'session-1234567890' }],
    ['aborted', { reason: 'user', sessionId: 'session-1234567890' }],
    ['blocked', { sessionId: 'session-1234567890' }],
    ['maxTokens', { sessionId: 'session-1234567890' }],
    ['toolFailed', { tool: 'web', error: 'timeout', sessionId: 'session-1234567890' }],
  ]
  for (const [kind, detail] of cases) {
    const text = buildNotification(kind, detail, 'text')
    assert.equal(text.type, 'text')
    assert.match(text.title, /^\[[wsif]\] DSH /)
    assert.match(text.content, /^DeepSeek Harness\n状态：/)
    assert.equal(text.content.includes('\nboom\n'), false)
    const markdown = buildNotification(kind, detail, 'markdown')
    assert.equal(markdown.type, 'markdown')
    assert.match(markdown.content, /^\*\*DeepSeek Harness\*\*\n/)
    assert.match(markdown.content, /\n- \*\*状态\*\*：/)
  }
  assert.match(buildNotification('approval', cases[0][1]).content, /工具：shell rm/)
  assert.match(buildNotification('aborted', cases[5][1]).content, /原因：用户取消/)
  const titled = buildNotification('completed', {
    sessionId: 'session-1234567890', sessionTitle: '排查登录\n超时',
  })
  assert.match(titled.content, /会话：排查登录 超时/)
  assert.ok(!titled.content.includes('session-1234'))
  assert.match(buildNotification('completed', { sessionId: 'session-1234567890', sessionTitle: '' }).content,
    /会话：session-/)
  assert.throws(() => buildNotification('unknown', {}), RangeError)
  assert.throws(() => buildNotification('completed', {}, 'html'), RangeError)
})

test('token messages use M for display and bare numeric values for PushMe data formats', () => {
  const snapshot = {
    sessionId: 'session-1234567890', uncachedInput: 100, output: 20, cacheRead: 30, cacheWrite: 0,
    total: 150, updatedAt: 1_800_000_000_000,
  }
  const history = [{ value: 100 }, { value: 120 }]
  assert.deepEqual(buildTokenMessage('data', snapshot, history, 3), { title: 'DSH Token 消耗', content: '0.00015', type: 'data' })
  const markdown = buildTokenMessage('markdata', snapshot, history, 3)
  assert.match(markdown.content, /累计 Token\*\*：0\.00015M/)
  assert.match(markdown.content, /未缓存输入：0\.0001M/)
  assert.match(markdown.content, /输出：0\.00002M/)
  assert.match(markdown.content, /缓存读取：0\.00003M/)
  assert.match(markdown.content, /会话：session-/)
  const tokenLines = markdown.content.split('\n')
  assert.equal(tokenLines.length, 7)
  assert.ok(tokenLines.slice(0, -1).every(line => line.startsWith('> ') && line.endsWith('  ')))
  assert.equal(tokenLines.at(-1).endsWith(' '), false)
  const chart = buildTokenMessage('chart', snapshot, history, 3)
  assert.equal(chart.content, 'line|3::0.0001,0.00012,0.00015')
  assert.equal(/[a-zA-Z]/.test(chart.content.split('::')[1]), false, 'chart values carry no unit suffix')
  assert.equal(buildTokenMessage('chart', snapshot, history, 3, 'bar').content, 'bar|3::0.0001,0.00012,0.00015')
  assert.equal(buildTokenMessage('chart', snapshot, history, 3, 'pie').content,
    'pie|4::100|未缓存输入,20|输出,30|缓存读,0|缓存写')
  const option = JSON.parse(buildTokenMessage('echarts', snapshot, history, 3).content)
  assert.equal(option.animation, false)
  assert.equal(option.series[0].type, 'line')
  assert.deepEqual(option.series[0].data, [0.0001, 0.00012, 0.00015])
  assert.equal(option.title.subtext, '累计 0.00015M')
  assert.equal(JSON.parse(buildTokenMessage('echarts', snapshot, history, 3, 'bar').content).series[0].type, 'bar')
  const pie = JSON.parse(buildTokenMessage('echarts', snapshot, history, 3, 'pie').content)
  assert.equal(pie.series[0].type, 'pie')
  assert.deepEqual(pie.series[0].data, [
    { name: '未缓存输入', value: 100 }, { name: '输出', value: 20 },
    { name: '缓存读', value: 30 }, { name: '缓存写', value: 0 },
  ])
  const svg = buildTokenMessage('svg', snapshot, history, 3)
  assert.match(svg.content, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/)
  assert.match(svg.content, /width="1080" height="528" viewBox="0 0 1080 528"/)
  assert.match(svg.content, />0\.00015M</)
  assert.match(svg.content, /<polyline/)
  const sparkline = /<polyline points="([^"]+)"/.exec(svg.content)
  const sparklineY = sparkline[1].trim().split(/\s+/).map(pair => Number(pair.split(',')[1]))
  assert.ok(Math.max(...sparklineY) + 4.5 < 354 - 36, 'the sparkline stroke stays clear of the timestamp glyphs')
  assert.match(svg.content, /<text x="60" y="354" fill="#94a3b8"[^>]*font-size="36">最近 3 次成功更新/)
  assert.match(svg.content, /stroke-width="9"/)
  assert.match(buildTokenMessage('svg', snapshot, [], 3).content, /<circle cx="849" cy="186" r="9"/)
  assert.throws(() => buildTokenMessage('chart', snapshot, history, 1), RangeError)
  assert.throws(() => buildTokenMessage('chart', snapshot, history, 61), RangeError)
  assert.throws(() => buildTokenMessage('chart', { total: NaN }, history, 3), RangeError)
  assert.throws(() => buildTokenMessage('chart', snapshot, history, 3, 'radar'), RangeError)
  assert.throws(() => buildTokenMessage('xml', snapshot, history, 3), RangeError)
})

test('Token display keeps precision below one million and rounds M consistently', () => {
  assert.equal(formatTokens(0), '0M')
  assert.equal(formatTokens(1), '0.000001M')
  assert.equal(formatTokens(150), '0.00015M')
  assert.equal(formatTokens(999_999), '0.999999M')
  assert.equal(formatTokens(1_000_000), '1M')
  assert.equal(formatTokens(1_500_000), '1.5M')
  assert.equal(formatTokens(1_234_567), '1.23M')
  assert.equal(formatTokens(12_350_000), '12.35M')
  assert.equal(formatTokens(123_456_789), '123.46M')
  assert.equal(formatTokens(1_000_000_000), '1,000M')
  assert.equal(tokenMillions(1_234_567), 1.234567)
})

test('wallet normalization merges currencies by decimal strings and prefers CNY', () => {
  const now = 1_800_000_000_000
  const wallet = normalizeBalance(
    [{ currency: 'USD', balance: '2.50' }, { currency: 'cny', balance: '10.10' }, { currency: 'CNY', balance: '0.05' }],
    [{ currency: 'CNY', balance: '0.20' }, { currency: 'USD', balance: '1.00' }, { currency: 'bad', balance: 'x' }],
    now,
  )
  assert.deepEqual(wallet, { currency: 'CNY', total: '10.35', toppedUp: '10.15', bonus: '0.20', updatedAt: now })
  assert.equal(normalizeBalance([], [], now), null)
  assert.equal(normalizeBalance([{ currency: 'USD', balance: '3' }], [], now).total, '3.00')
})

test('balance messages use official wallet snapshots in all formats', () => {
  const snapshot = { currency: 'CNY', total: '10.35', toppedUp: '10.15', bonus: '0.20', updatedAt: 1_800_000_000_000 }
  const history = [{ value: 12.35 }]
  assert.equal(buildBalanceMessage('data', snapshot, history, 4).content, '10.35')
  const markdown = buildBalanceMessage('markdata', snapshot, history, 4).content
  assert.match(markdown, /可用余额\*\*：¥10.35/)
  assert.match(markdown, /充值余额：¥10.15/)
  assert.match(markdown, /赠金余额：¥0.20/)
  const balanceLines = markdown.split('\n')
  assert.equal(balanceLines.length, 5)
  assert.ok(balanceLines.slice(0, -1).every(line => line.startsWith('> ') && line.endsWith('  ')))
  assert.equal(balanceLines.at(-1).endsWith(' '), false)
  assert.ok(!markdown.includes('最近更新') && !markdown.includes('2027'))
  assert.match(markdown, /来源：DeepSeek Harness 官方账户钱包/)
  assert.equal(buildBalanceMessage('chart', snapshot, history, 4).content, 'line|4::12.35,10.35')
  assert.equal(buildBalanceMessage('chart', snapshot, history, 4, 'bar').content, 'bar|4::12.35,10.35')
  assert.equal(buildBalanceMessage('chart', snapshot, history, 4, 'pie').content,
    'pie|2::10.15|充值余额,0.2|赠金余额')
  assert.deepEqual(JSON.parse(buildBalanceMessage('echarts', snapshot, history, 4).content).series[0].data, [12.35, 10.35])
  assert.equal(JSON.parse(buildBalanceMessage('echarts', snapshot, history, 4, 'bar').content).series[0].type, 'bar')
  assert.deepEqual(JSON.parse(buildBalanceMessage('echarts', snapshot, history, 4, 'pie').content).series[0].data,
    [{ name: '充值余额', value: 10.15 }, { name: '赠金余额', value: 0.2 }])
  const svg = buildBalanceMessage('svg', snapshot, history, 4).content
  assert.match(svg, /width="1080" height="528" viewBox="0 0 1080 528"/)
  assert.match(svg, />¥10\.35</)
  assert.match(svg, /<polyline/)
  assert.doesNotMatch(svg, /最近更新/)
  assert.throws(() => buildBalanceMessage('chart', { total: null }, history, 4), RangeError)
  assert.throws(() => buildBalanceMessage('chart', snapshot, history, 4, 'scatter'), RangeError)
})

test('balance markdata displays cents without changing raw wallet precision', () => {
  const snapshot = {
    currency: 'CNY', total: '10.3451', toppedUp: '10.1250', bonus: '0.2201', updatedAt: 1_800_000_000_000,
  }
  assert.equal(formatMoney('CNY', '9.999'), '¥10.00')
  assert.equal(formatMoney('USD', '1.005'), '$1.01')
  const markdown = buildBalanceMessage('markdata', snapshot, [{ value: 10.3451 }], 4).content
  assert.match(markdown, /可用余额\*\*：¥10\.35/)
  assert.match(markdown, /充值余额：¥10\.13/)
  assert.match(markdown, /赠金余额：¥0\.22/)
  assert.equal(buildBalanceMessage('data', snapshot, [{ value: 10.3451 }], 4).content, '10.3451')
  assert.equal(normalizeBalance(
    [{ currency: 'CNY', balance: '10.1250' }],
    [{ currency: 'CNY', balance: '0.2201' }],
    1_800_000_000_000,
  ).total, '10.3451')
})
