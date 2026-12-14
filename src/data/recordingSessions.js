/**
 * 26 场录音星历资料（Recording Constellation · Sprint 7 Stage 1）
 * 来源：用户提供的「Recording Sessions with Mr. Eason Chan」场次表截图，逐行转录。
 *
 * 设计约束（Stage 0 只读检查结论）：
 * - 场次信息与专辑信息分开：一场可对应 0..N 张专辑（albumIds 数组），不假设 26 场 = 26 张专辑。
 * - albumId = 封面文件名（不含 .jpg），与 data/albums.js 的 name、data/albumSongs.js 的 key 一致。
 *   项目当前无显式专辑 ID；文件名是唯一稳定、可映射到 ALBUMS 索引的键。
 * - albumLabels 保留图中原始文字（繁简 / 标点 / 省略号原样），不据封面内容推测。
 * - unmapped：图中出现但无法精确匹配项目封面文件名的文字，原文保留，待核实后再决定是否映射。
 * - 本模块为纯数据 + 纯函数，不 import data/albums.js（后者用 import.meta.glob，Node 测试无法直接导入）。
 */

export const RECORDING_INFO = {
  presenter: "McDonald's Presents",
  title: 'Recording Sessions with Mr. Eason Chan',
  venue: 'Lyric Theatre - The Hong Kong Academy for Performing Arts',
  time: '8PM',
  startTime: '20:00', // 图中 8PM 的 24 小时制写法（同一字段，非推测）
  price: '$1280* $980',
  priceNote: '* 星号含义截图中未说明（待核实）',
}

/** 活动时区：香港时间（演出场地在香港）；日期状态一律按此时区计算 */
export const EVENT_TIMEZONE = 'Asia/Hong_Kong'

/**
 * 专辑 ID 表：封面文件名（不含 .jpg）。
 * 顺序 = 场次顺序：按 SESSIONS（场次 1→26）依次展开各场 albumIds，
 * 与 data/albums.js 排序后的 ALBUMS 顺序一致（专辑展厅环位 = 场次序，
 * 场次 01 的专辑排在环第 1 位）。
 * 维护约束：新增/删除 src/assets/albums/*.jpg 或调整场次映射时，
 * 须同步本表与 data/albumSongs.js 的 key，否则 findAlbumIndex 结果错位。
 */
export const ALBUM_IDS = [
  '陈奕迅',
  '与我常在',
  'Great_5000_Secs',
  'Great_5000_Secs_Vol.2',
  'Sound_&_Sight',
  'The Easy Ride',
  'H³M',
  'Taste the Atmosphere',
  'Stranger Under My Skin',
  '不想放手',
  '4 A Change & Hits',
  '幸福',
  '新生活',
  '黑白灰',
  'Special Thanks To',
  "What's Going On",
  '认了吧',
  'Life Continues',
  'Time Flies',
  'Solidays',
  '？',
  '天佑爱人',
  'Listen To Eason Chan',
  'Nothing_Really_Matters',
  '怎么样',
  'The_Line-up',
  'Live for Today',
  '打得火热',
  '反正是我',
  '上五楼的快活',
  '我的快樂時代',
  'Shall We Dance？Shall We Talk!',
  'U 87',
]

/**
 * 专辑发行年份表：逐字转录自官方场次表截图（每张专辑名后标注的年份）。
 * - ？ 专辑年份经用户确认补为 2011（原截图未单列）。
 * - 场次 16 三张封面（Great_5000_Secs / Vol.2 / Sound_&_Sight）按用户确认统一标 2004，
 *   对应表中该场专辑「I Had A Great Time! · 2004」。
 */
export const YEAR_BY_ALBUM = {
  '陈奕迅': '1996',
  '与我常在': '1997',
  'The Easy Ride': '2001',
  'H³M': '2009',
  'Taste the Atmosphere': '2010',
  'Stranger Under My Skin': '2011',
  '不想放手': '2008',
  '4 A Change & Hits': '2002',
  '幸福': '1999',
  '新生活': '1998',
  '黑白灰': '2003',
  'Special Thanks To': '2002',
  "What's Going On": '2006',
  '认了吧': '2007',
  'Life Continues': '2006',
  'Time Flies': '2010',
  'Solidays': '2008',
  '？': '2011',
  '天佑爱人': '1999',
  'Listen To Eason Chan': '2007',
  'Nothing_Really_Matters': '2000',
  '怎么样': '2005',
  'The_Line-up': '2002',
  'Live for Today': '2003',
  '打得火热': '2000',
  '反正是我': '2001',
  '上五楼的快活': '2009',
  '我的快樂時代': '1998',
  'Shall We Dance？Shall We Talk!': '2001',
  'U 87': '2005',
  'Great_5000_Secs': '2004',
  'Great_5000_Secs_Vol.2': '2004',
  'Sound_&_Sight': '2004',
}

/**
 * 专辑唱片公司表：按公开资料核实的发行厂牌（华星 → 英皇/MusicPlus → 新艺宝）。
 * 只记录可核实的唱片公司；未核实的专辑不写入，界面也不显示。
 * 与 ALBUM_IDS / YEAR_BY_ALBUM 使用相同封面文件名作 key。
 */
export const LABEL_BY_ALBUM = {
  '陈奕迅': '华星唱片',
  '与我常在': '华星唱片',
  'Great_5000_Secs': '英皇娱乐',
  'Great_5000_Secs_Vol.2': '英皇娱乐',
  'Sound_&_Sight': '英皇娱乐',
  'The Easy Ride': '英皇娱乐',
  'H³M': '新艺宝唱片',
  'Taste the Atmosphere': '新艺宝唱片',
  'Stranger Under My Skin': '新艺宝唱片',
  '不想放手': '新艺宝唱片',
  '4 A Change & Hits': '英皇娱乐',
  '幸福': '华星唱片',
  '新生活': '华星唱片',
  '黑白灰': '英皇娱乐',
  'Special Thanks To': '英皇娱乐',
  "What's Going On": '新艺宝唱片',
  '认了吧': '新艺宝唱片',
  'Life Continues': '新艺宝唱片',
  'Time Flies': '新艺宝唱片',
  'Solidays': '新艺宝唱片',
  '？': '新艺宝唱片',
  '天佑爱人': '华星唱片',
  'Listen To Eason Chan': '新艺宝唱片',
  'Nothing_Really_Matters': '华星唱片',
  '怎么样': '新艺宝唱片',
  'The_Line-up': '英皇娱乐',
  'Live for Today': '英皇娱乐',
  '打得火热': '英皇娱乐',
  '反正是我': '英皇娱乐',
  '上五楼的快活': '新艺宝唱片',
  '我的快樂時代': '华星唱片',
  'Shall We Dance？Shall We Talk!': '英皇娱乐',
  'U 87': '新艺宝唱片',
}

/** albumId → ALBUMS 数组索引（= focusIndex）；返回 -1 表示未找到，不可当作有效 focusIndex */
export function findAlbumIndex(albumId) {
  return ALBUM_IDS.indexOf(albumId)
}

/**
 * 26 场，按日期升序。
 * 字段：id / date(YYYY-MM-DD) / month / day / weekday / albumLabels(图中原文) /
 *       albumIds(可映射到封面的 ID 数组) / unmapped(无法映射的原文数组)
 */
const RAW_SESSIONS = [
  // —— DEC 2026 ——
  {
    id: 'rs-20261212', date: '2026-12-12', month: '2026-12', day: 12, weekday: 'SAT',
    albumLabels: ['陳奕迅'], albumIds: ['陈奕迅'], unmapped: [],
  },
  {
    id: 'rs-20261213', date: '2026-12-13', month: '2026-12', day: 13, weekday: 'SUN',
    albumLabels: ['與我常在'], albumIds: ['与我常在'], unmapped: [],
  },
  {
    id: 'rs-20261216', date: '2026-12-16', month: '2026-12', day: 16, weekday: 'WED',
    // 用户确认：本场对应三张封面（原文件 I Had A Great Time1/2/3 已被替换为下列三张）；
    // 原表文字保留在 albumLabels。
    albumLabels: ['I Had A Great Time!'],
    albumIds: ['Great_5000_Secs', 'Great_5000_Secs_Vol.2', 'Sound_&_Sight'], unmapped: [],
  },
  {
    id: 'rs-20261217', date: '2026-12-17', month: '2026-12', day: 17, weekday: 'THU',
    albumLabels: ['The Easy Ride'], albumIds: ['The Easy Ride'], unmapped: [],
  },
  {
    id: 'rs-20261219', date: '2026-12-19', month: '2026-12', day: 19, weekday: 'SAT',
    albumLabels: ['H³M'], albumIds: ['H³M'], unmapped: [],
  },
  {
    id: 'rs-20261220', date: '2026-12-20', month: '2026-12', day: 20, weekday: 'SUN',
    albumLabels: ['Taste the Atmosphere', 'Stranger Under My Skin'],
    albumIds: ['Taste the Atmosphere', 'Stranger Under My Skin'], unmapped: [],
  },
  {
    id: 'rs-20261223', date: '2026-12-23', month: '2026-12', day: 23, weekday: 'WED',
    albumLabels: ['不想放手'], albumIds: ['不想放手'], unmapped: [],
  },
  {
    id: 'rs-20261224', date: '2026-12-24', month: '2026-12', day: 24, weekday: 'THU',
    albumLabels: ['4 A Change', '幸福', '新生活'],
    // 封面 Eason_4_A_Change_&_Hits.jpg 文字为「eason 4 a change & hits」，与原文 4 A Change 可核实对应
    albumIds: ['4 A Change & Hits', '幸福', '新生活'], unmapped: [],
  },
  {
    id: 'rs-20261226', date: '2026-12-26', month: '2026-12', day: 26, weekday: 'SAT',
    albumLabels: ['黑·白·灰'], albumIds: ['黑白灰'], unmapped: [],
  },
  {
    id: 'rs-20261227', date: '2026-12-27', month: '2026-12', day: 27, weekday: 'SUN',
    albumLabels: ['Special Thanks To...'], albumIds: ['Special Thanks To'], unmapped: [],
  },

  // —— JAN 2027 ——
  {
    id: 'rs-20270106', date: '2027-01-06', month: '2027-01', day: 6, weekday: 'WED',
    albumLabels: ["What's Going On...?"], albumIds: ["What's Going On"], unmapped: [],
  },
  {
    id: 'rs-20270107', date: '2027-01-07', month: '2027-01', day: 7, weekday: 'THU',
    albumLabels: ['認了吧'], albumIds: ['认了吧'], unmapped: [],
  },
  {
    id: 'rs-20270109', date: '2027-01-09', month: '2027-01', day: 9, weekday: 'SAT',
    albumLabels: ['Life Continues...', 'Time Flies'],
    albumIds: ['Life Continues', 'Time Flies'], unmapped: [],
  },
  {
    id: 'rs-20270110', date: '2027-01-10', month: '2027-01', day: 10, weekday: 'SUN',
    // 用户确认：原表 "Other Solidays ?" 对应 Solidays 与 ？ 两张封面；原表文字保留在 albumLabels。
    albumLabels: ['Other Solidays ?'],
    albumIds: ['Solidays', '？'], unmapped: [],
  },
  {
    id: 'rs-20270123', date: '2027-01-23', month: '2027-01', day: 23, weekday: 'SAT',
    albumLabels: ['天佑愛人'], albumIds: ['天佑爱人'], unmapped: [],
  },
  {
    id: 'rs-20270124', date: '2027-01-24', month: '2027-01', day: 24, weekday: 'SUN',
    albumLabels: ['Listen To Eason Chan'], albumIds: ['Listen To Eason Chan'], unmapped: [],
  },
  {
    id: 'rs-20270127', date: '2027-01-27', month: '2027-01', day: 27, weekday: 'WED',
    albumLabels: ['Nothing Really Matters'], albumIds: ['Nothing_Really_Matters'], unmapped: [],
  },
  {
    id: 'rs-20270128', date: '2027-01-28', month: '2027-01', day: 28, weekday: 'THU',
    albumLabels: ['怎麼樣'], albumIds: ['怎么样'], unmapped: [],
  },
  {
    id: 'rs-20270130', date: '2027-01-30', month: '2027-01', day: 30, weekday: 'SAT',
    albumLabels: ['The Line-Up'], albumIds: ['The_Line-up'], unmapped: [],
  },
  {
    id: 'rs-20270131', date: '2027-01-31', month: '2027-01', day: 31, weekday: 'SUN',
    // 封面 Live for Today.jpg 与原文 Live For Today 文字一致（仅大小写差异），可核实对应
    albumLabels: ['Live For Today'], albumIds: ['Live for Today'], unmapped: [],
  },

  // —— FEB 2027 ——
  {
    id: 'rs-20270212', date: '2027-02-12', month: '2027-02', day: 12, weekday: 'FRI',
    albumLabels: ['打得火熱'], albumIds: ['打得火热'], unmapped: [],
  },
  {
    id: 'rs-20270213', date: '2027-02-13', month: '2027-02', day: 13, weekday: 'SAT',
    albumLabels: ["It's me 反正是我"], albumIds: ['反正是我'], unmapped: [],
  },
  {
    id: 'rs-20270216', date: '2027-02-16', month: '2027-02', day: 16, weekday: 'TUE',
    albumLabels: ['上五樓的快活'], albumIds: ['上五楼的快活'], unmapped: [],
  },
  {
    id: 'rs-20270217', date: '2027-02-17', month: '2027-02', day: 17, weekday: 'WED',
    albumLabels: ['我的快樂時代'], albumIds: ['我的快樂時代'], unmapped: [],
  },
  {
    id: 'rs-20270219', date: '2027-02-19', month: '2027-02', day: 19, weekday: 'FRI',
    albumLabels: ['Shall We Dance? Shall We Talk!'],
    albumIds: ['Shall We Dance？Shall We Talk!'], unmapped: [],
  },
  {
    id: 'rs-20270220', date: '2027-02-20', month: '2027-02', day: 20, weekday: 'SAT',
    albumLabels: ['U87'], albumIds: ['U 87'], unmapped: [],
  },
]

/**
 * 对外场次表：在逐行转录结果上补齐任务书要求的稳定字段。
 * sessionNumber 由1开始按已核实日期顺序生成（不依赖数组下标作为唯一 ID）；
 * startTime / venue 来自同一张官方场次表顶部信息，scheduleSource 标明来源。
 */
export const SESSIONS = RAW_SESSIONS.map((s, i) => ({
  ...s,
  sessionNumber: i + 1,
  startTime: RECORDING_INFO.startTime,
  venue: RECORDING_INFO.venue,
  scheduleSource: 'official',
}))

/** 月份分组（顺序与截图一致：DEC 2026 / JAN 2027 / FEB 2027） */
export const MONTHS = [
  { key: '2026-12', label: 'DEC 2026' },
  { key: '2027-01', label: 'JAN 2027' },
  { key: '2027-02', label: 'FEB 2027' },
]

/** 按月份分组的完整场次列表（纯函数，供星历面板直接消费） */
export function sessionsByMonth() {
  return MONTHS.map((m) => ({
    ...m,
    sessions: SESSIONS.filter((s) => s.month === m.key),
  }))
}

/** 按 id 取单场；未找到返回 null */
export function getSession(id) {
  return SESSIONS.find((s) => s.id === id) || null
}

/**
 * 按专辑 ID 反查场次（专辑详情用）：只比对 albumIds，不依赖任何数组下标。
 * 一张专辑可对应 0..N 场；返回按日期升序的新数组，不暴露内部 SESSIONS 引用。
 * 未映射的场次不会因「看起来像」而被填入，未核实关联保持缺席。
 * 可选第二参数仅用于测试多场次场景，不写入应用数据。
 */
export function sessionsByAlbumId(albumId, sessions = SESSIONS) {
  if (!albumId) return []
  return sessions.filter((s) => s.albumIds.includes(albumId))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
}

/** 汇总所有未映射文字（待核实清单），每项带场次 id 与日期 */
export function unmappedLabels() {
  const acc = []
  for (const s of SESSIONS) {
    for (const label of s.unmapped) acc.push({ sessionId: s.id, date: s.date, label })
  }
  return acc
}

/** 香港时区的今天（YYYY-MM-DD），用于日期状态推导；无副作用、可注入 now 测试 */
export function eventToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: EVENT_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now)
  const get = (type) => parts.find((p) => p.type === type)?.value
  return `${get('year')}-${get('month')}-${get('day')}`
}

/**
 * 日期状态（仅由日期推导，不代表实时录制状态）：
 * upcoming 未来 / recording 当天（仅日期提示）/ completed 已过。
 */
export function sessionStatus(session, now = new Date()) {
  const today = eventToday(now)
  if (session.date === today) return 'recording'
  return session.date > today ? 'upcoming' : 'completed'
}

/**
 * 数据校验：ID/编号/日期合法性、专辑 ID 必须存在、未核实项不得伪造映射。
 * 返回 { ok, errors }；纯函数，供数据测试与运行期自检使用。
 */
export function validateSessions(sessions = SESSIONS, albumIds = ALBUM_IDS) {
  const errors = []
  const ids = new Set()
  const numbers = new Set()
  const validAlbums = new Set(albumIds)
  for (const s of sessions) {
    if (!s.id || ids.has(s.id)) errors.push(`重复或空 ID: ${s.id}`)
    ids.add(s.id)
    if (!Number.isInteger(s.sessionNumber) || numbers.has(s.sessionNumber)) {
      errors.push(`重复或非法场次编号: ${s.sessionNumber} (${s.id})`)
    }
    numbers.add(s.sessionNumber)
    const parsed = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.date || '')
    if (!parsed) {
      errors.push(`非法日期: ${s.date} (${s.id})`)
    } else {
      const [, y, m, d] = parsed
      const dt = new Date(Date.UTC(+y, +m - 1, +d))
      if (dt.getUTCFullYear() !== +y || dt.getUTCMonth() + 1 !== +m || dt.getUTCDate() !== +d) {
        errors.push(`非法日期: ${s.date} (${s.id})`)
      }
    }
    if (!Array.isArray(s.albumIds)) {
      errors.push(`albumIds 非数组: ${s.id}`)
      continue
    }
    for (const a of s.albumIds) {
      if (!validAlbums.has(a)) errors.push(`引用不存在的专辑: ${a} (${s.id})`)
    }
    // 未核实项保持空 albumIds、原文留在 unmapped；填入不存在专辑会被上面的有效 ID 检查拦下。
  }
  return { ok: errors.length === 0, errors }
}

export default SESSIONS
