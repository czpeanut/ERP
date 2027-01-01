/**
 * 試用導覽（/tour）的情境與步驟。每一步以示範帳號（種子資料的 email）登入後前往指定頁面。
 * 只在試用模式（SHOW_DEV_LOGIN）顯示；帳號 ID 由 GET /dev/demo-users 依 email 查出。
 */
export const DEMO_ACCOUNTS = {
  hq: { email: 'hq@example.com', label: '總部管理者' },
  region: { email: 'region.north@example.com', label: '北區主任' },
  manager: { email: 'manager.tpe@example.com', label: '台北主任' },
  leader: { email: 'leader.math@example.com', label: '北部國中數學負責人' },
  teacher: { email: 'teacher.wang@example.com', label: '王老師' },
  vendor: { email: 'vendor@example.com', label: '大地印刷 林經理' },
} as const;

export type DemoAccount = keyof typeof DEMO_ACCOUNTS;

/** 導覽的故事以台北總校為主：有這間分校權限的帳號，換帳號時預設選它。 */
export const TOUR_BRANCH_CODE = 'TPE-01';

export interface TourStep {
  as: DemoAccount;
  path: string;
  title: string;
  detail: string;
}

export interface TourScenario {
  id: string;
  title: string;
  summary: string;
  steps: TourStep[];
}

export const TOUR_SCENARIOS: TourScenario[] = [
  {
    id: 'books',
    title: '書務：從叫書到送達、發書',
    summary:
      '分校叫書會依廠商自動拆單並通知廠商；廠商在自己的入口確認與送達，送達後自動記入分校書庫。',
    steps: [
      {
        as: 'leader',
        path: '/team/books',
        title: '團隊設定書單',
        detail: '依學期、年級設定書單與廠商；可以把上一學期的書單複製到新學期。',
      },
      {
        as: 'manager',
        path: '/book-orders',
        title: '分校叫書',
        detail: '按「叫書」，選書與數量後送出。下方列表會出現剛建立的叫書單與狀態。',
      },
      {
        as: 'vendor',
        path: '/vendor',
        title: '廠商確認並送達',
        detail:
          '右上角鈴鐺會有新訂單通知。打開訂單按「確認」並填預計送出日，送到後按「標記送達」。',
      },
      {
        as: 'manager',
        path: '/book-inventory',
        title: '書庫入庫與發書',
        detail:
          '送達的書自動入庫。可以「發書」給學生（不會發成負數），也可以「匯出書庫」成 Excel。',
      },
      {
        as: 'hq',
        path: '/book-stats',
        title: '總部看書務統計',
        detail: '各分校、各廠商的叫書數量與金額，可匯出 Excel。',
      },
    ],
  },
  {
    id: 'tasks',
    title: '任務指派與數據回報',
    summary: '區主任把任務派給分校並追蹤繳交；分校定期填數據回報，系統自動對照上期與去年同期。',
    steps: [
      {
        as: 'region',
        path: '/tasks',
        title: '區主任指派任務',
        detail:
          '按「指派任務」，對象選分校、團隊或個人；一次可以設多個截止日，會各自建立一筆任務。',
      },
      {
        as: 'manager',
        path: '/my-tasks',
        title: '分校繳交任務',
        detail: '依截止時間排序，逾期會標紅。貼上雲端連結後按「繳交」，指派者會收到通知。',
      },
      {
        as: 'manager',
        path: '/reports',
        title: '分校填數據回報',
        detail: '打開「每月招生回報」，填完按「送出回報」。表格會同時顯示上期與去年同期的數字。',
      },
      {
        as: 'region',
        path: '/report-forms',
        title: '區主任看回報狀況',
        detail: '打開「每月招生回報」，看各分校各期的繳交狀況；還沒交的分校可以一鍵提醒。',
      },
      {
        as: 'hq',
        path: '/monthly-stats',
        title: '總部數據統整',
        detail: '講師月報的統計、趨勢與排名。',
      },
    ],
  },
  {
    id: 'monthly',
    title: '講師月報',
    summary: '講師每月填寫學生數、試聽數、留班數；團隊負責人看團隊內每位講師的狀況。',
    steps: [
      {
        as: 'teacher',
        path: '/my-monthly-reports',
        title: '講師填月報',
        detail: '選月份填入數字後按「繳交」。每月 1～7 日，系統會提醒還沒繳上個月月報的講師。',
      },
      {
        as: 'leader',
        path: '/team/monthly-reports',
        title: '團隊負責人看月報',
        detail: '團隊內每位講師的月報、未繳名單與趨勢。',
      },
    ],
  },
  {
    id: 'plans',
    title: '排課校稿',
    summary: '分校排好一學期的課表後，依序送班部校稿、團隊校稿，講師確認後定稿。',
    steps: [
      {
        as: 'manager',
        path: '/schedule-plans',
        title: '分校排課與送校稿',
        detail: '打開課表版本，排好課後按「送班部校稿」，接著「送團隊校稿」。',
      },
      {
        as: 'leader',
        path: '/team/plan-reviews',
        title: '團隊校稿',
        detail: '打開送來的課表版本，檢查自己團隊的課，沒問題就按「勾選校稿完成」。',
      },
      {
        as: 'teacher',
        path: '/my-plan-schedules',
        title: '講師確認課表',
        detail: '講師看自己被排到的課，按「送出回覆」確認或提出問題。',
      },
    ],
  },
  {
    id: 'billing',
    title: '學費帳務與課表',
    summary: '報名後自動開立帳單，收款可一次沖多張帳單並列印收據；課表會擋下老師與教室的時段衝突。',
    steps: [
      {
        as: 'manager',
        path: '/students',
        title: '學生與報名',
        detail: '新增學生後到班級報名，系統會依收費方案自動開立帳單。',
      },
      {
        as: 'manager',
        path: '/invoices',
        title: '帳單與收款',
        detail: '按「收款」選帳單沖帳，完成後可以開收據 PDF。',
      },
      {
        as: 'manager',
        path: '/timetable',
        title: '課表',
        detail: '依班級、老師或教室查看；改期、換老師時，時段衝突會被擋下。',
      },
    ],
  },
  {
    id: 'org',
    title: '總部：組織與廠商',
    summary: '品牌、區域、縣市區、分校與團隊的設定，以及書務廠商的管理。',
    steps: [
      {
        as: 'hq',
        path: '/organization',
        title: '組織架構',
        detail: '品牌 → 區域 → 縣市區 → 分校，以及團隊與成員。',
      },
      {
        as: 'hq',
        path: '/vendors',
        title: '廠商',
        detail: '新增廠商與聯絡 Email，並建立廠商的登入帳號。',
      },
    ],
  },
];
