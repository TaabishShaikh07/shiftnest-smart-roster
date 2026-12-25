import {
  ActivityLog,
  Brand,
  CalendarModel,
  CoverageRule,
  Employee,
  Holiday,
  LeaveRequest,
  MonthKey,
  Pod,
  ProcessInfo,
  WorkspaceSettings,
} from '../types/roster';

export interface MonthMeta {
  key: MonthKey;
  label: string;
  shortLabel: string;
  year: number;
  monthIndex: number; // 0-indexed JS month
  daysInMonth: number;
  firstDayOfWeek: number; // 0 = Sun ... 6 = Sat
  referenceDay: number; // "today" for executive dashboard stats
}

export const MONTHS: Record<MonthKey, MonthMeta> = {
  '2026-11': {
    key: '2026-11',
    label: 'November 2026',
    shortLabel: 'Nov',
    year: 2026,
    monthIndex: 10,
    daysInMonth: 30,
    firstDayOfWeek: 0, // Nov 1, 2026 is Sunday
    referenceDay: 18,
  },
  '2026-12': {
    key: '2026-12',
    label: 'December 2026',
    shortLabel: 'Dec',
    year: 2026,
    monthIndex: 11,
    daysInMonth: 31,
    firstDayOfWeek: 2, // Dec 1, 2026 is Tuesday
    referenceDay: 23,
  },
  '2027-01': {
    key: '2027-01',
    label: 'January 2027',
    shortLabel: 'Jan',
    year: 2027,
    monthIndex: 0,
    daysInMonth: 31,
    firstDayOfWeek: 5, // Jan 1, 2027 is Friday
    referenceDay: 12,
  },
};

export const MONTH_LIST: MonthKey[] = ['2026-11', '2026-12', '2027-01'];

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export const CALENDAR_MODEL_LABEL: Record<CalendarModel, string> = {
  '365': '365-Day',
  DAILY_EX_HOL: 'Daily ex. Hol',
  MON_SAT_EX_HOL: 'Sun & Hol Off',
};

export const SEED_PODS: Pod[] = [
  {
    id: 'pod-alpha',
    name: 'Pod Alpha',
    label: 'Beauty & Care',
    leadId: 'DS-1001',
    focus: 'Skincare, cosmetics, and high-touch post-purchase CX.',
    targetHeadcount: 8,
  },
  {
    id: 'pod-bravo',
    name: 'Pod Bravo',
    label: 'Apparel & Fit',
    leadId: 'DS-1009',
    focus: 'Athleisure exchanges, sizing support, and cart recovery.',
    targetHeadcount: 7,
  },
  {
    id: 'pod-charlie',
    name: 'Pod Charlie',
    label: 'Wellness',
    leadId: 'DS-1016',
    focus: 'Subscription retention, nutrition queries, and NDR outreach.',
    targetHeadcount: 6,
  },
  {
    id: 'pod-delta',
    name: 'Pod Delta',
    label: 'Home & Living',
    leadId: 'DS-1022',
    focus: 'Order fulfillment, fragile-item claims, and repeat orders.',
    targetHeadcount: 6,
  },
  {
    id: 'pod-echo',
    name: 'Pod Echo',
    label: 'Electronics',
    leadId: 'DS-1028',
    focus: 'Warranty triage, COD verification, and rapid ticket resolution.',
    targetHeadcount: 5,
  },
];

export const SEED_PROCESSES: ProcessInfo[] = [
  {
    code: 'CS',
    name: 'Customer Support',
    description: 'Omnichannel email, WhatsApp, and live chat ticket handling across pre- and post-order queries.',
    slaResponseTime: '< 15 min',
    priority: 'Critical',
  },
  {
    code: 'ACC',
    name: 'Abandoned Cart',
    description: 'Proactive outbound follow-up to recover high-intent checkout drop-offs within the first 2 hours.',
    slaResponseTime: '< 30 min',
    priority: 'High',
  },
  {
    code: 'NDR',
    name: 'Non-Delivery Resolution',
    description: 'Carrier exception outreach and address re-confirmation to prevent RTO losses.',
    slaResponseTime: '< 2 hrs',
    priority: 'Critical',
  },
  {
    code: 'Retention',
    name: 'Retention & Winback',
    description: 'Subscription renewals, VIP follow-ups, and reorder nudges for repeat D2C buyers.',
    slaResponseTime: '< 4 hrs',
    priority: 'Standard',
  },
  {
    code: 'Order Mgmt',
    name: 'Order Management',
    description: 'COD confirmation, modifications, cancellations, and warehouse escalation workflows.',
    slaResponseTime: '< 1 hr',
    priority: 'High',
  },
];

export const SEED_BRANDS: Brand[] = [
  {
    id: 'br-glowcraft',
    name: 'GlowCraft D2C',
    pod: 'Pod Alpha',
    staffingModel: 'Single Owner',
    calendarModel: '365',
    primaryOwnerId: 'DS-1001',
    slaTarget: 98,
    minDailyStaff: 1,
    category: 'Skincare',
  },
  {
    id: 'br-aurafit',
    name: 'AuraFit Athleisure',
    pod: 'Pod Bravo',
    staffingModel: 'Multi-Staff',
    calendarModel: '365',
    primaryOwnerId: 'DS-1009',
    slaTarget: 99,
    minDailyStaff: 2,
    category: 'Apparel',
  },
  {
    id: 'br-velvetskin',
    name: 'VelvetSkin Organics',
    pod: 'Pod Alpha',
    staffingModel: 'Single Owner',
    calendarModel: 'DAILY_EX_HOL',
    primaryOwnerId: 'DS-1002',
    slaTarget: 96,
    minDailyStaff: 1,
    category: 'Organic Beauty',
  },
  {
    id: 'br-purebite',
    name: 'PureBite Nutrition',
    pod: 'Pod Charlie',
    staffingModel: 'Multi-Staff',
    calendarModel: '365',
    primaryOwnerId: 'DS-1016',
    slaTarget: 99,
    minDailyStaff: 2,
    category: 'Nutrition',
  },
  {
    id: 'br-nestcraft',
    name: 'NestCraft Home',
    pod: 'Pod Delta',
    staffingModel: 'Single Owner',
    calendarModel: 'MON_SAT_EX_HOL',
    primaryOwnerId: 'DS-1022',
    slaTarget: 95,
    minDailyStaff: 1,
    category: 'Home Decor',
  },
  {
    id: 'br-urbanbrew',
    name: 'UrbanBrew Coffee',
    pod: 'Pod Charlie',
    staffingModel: 'Single Owner',
    calendarModel: 'DAILY_EX_HOL',
    primaryOwnerId: 'DS-1019',
    slaTarget: 96,
    minDailyStaff: 1,
    category: 'Beverages',
  },
  {
    id: 'br-kinetix',
    name: 'Kinetix Gear',
    pod: 'Pod Bravo',
    staffingModel: 'Single Owner',
    calendarModel: 'MON_SAT_EX_HOL',
    primaryOwnerId: 'DS-1012',
    slaTarget: 95,
    minDailyStaff: 1,
    category: 'Fitness Gear',
  },
  {
    id: 'br-lumapet',
    name: 'LumaPet Care',
    pod: 'Pod Delta',
    staffingModel: 'Single Owner',
    calendarModel: 'DAILY_EX_HOL',
    primaryOwnerId: 'DS-1023',
    slaTarget: 96,
    minDailyStaff: 1,
    category: 'Pet Care',
  },
  {
    id: 'br-verve',
    name: 'Verve Eyewear',
    pod: 'Pod Echo',
    staffingModel: 'Single Owner',
    calendarModel: 'MON_SAT_EX_HOL',
    primaryOwnerId: 'DS-1029',
    slaTarget: 95,
    minDailyStaff: 1,
    category: 'Eyewear',
  },
  {
    id: 'br-voltedge',
    name: 'VoltEdge Audio',
    pod: 'Pod Echo',
    staffingModel: 'Single Owner',
    calendarModel: '365',
    primaryOwnerId: 'DS-1028',
    slaTarget: 98,
    minDailyStaff: 1,
    category: 'Consumer Audio',
  },
];

export const SEED_EMPLOYEES: Employee[] = [
  // Pod Alpha (8)
  { id: 'DS-1001', name: 'Aarav Mehta', role: 'Pod Lead', pod: 'Pod Alpha', brand: 'GlowCraft D2C', processes: ['CS', 'NDR'], prefOff: 0, model: '365', status: 'Active', isPrimaryOwner: true, email: 'aarav.mehta@datastraw.ops' },
  { id: 'DS-1002', name: 'Diya Kapoor', role: 'Senior Specialist', pod: 'Pod Alpha', brand: 'VelvetSkin Organics', processes: ['CS', 'ACC'], prefOff: 0, model: 'DAILY_EX_HOL', status: 'Active', isPrimaryOwner: true, email: 'diya.kapoor@datastraw.ops', backupForBrand: 'GlowCraft D2C' },
  { id: 'DS-1003', name: 'Riya Sen', role: 'Retention Specialist', pod: 'Pod Alpha', brand: 'VelvetSkin Organics', processes: ['Retention'], prefOff: 3, model: 'DAILY_EX_HOL', status: 'Active', isPrimaryOwner: false, email: 'riya.sen@datastraw.ops' },
  { id: 'DS-1004', name: 'Vikram Joshi', role: 'Ops Associate', pod: 'Pod Alpha', brand: 'GlowCraft D2C', processes: ['Order Mgmt'], prefOff: 2, model: '365', status: 'Active', isPrimaryOwner: false, email: 'vikram.joshi@datastraw.ops' },
  { id: 'DS-1005', name: 'Ananya Iyer', role: 'NDR Analyst', pod: 'Pod Alpha', brand: 'VelvetSkin Organics', processes: ['NDR'], prefOff: 5, model: 'DAILY_EX_HOL', status: 'Active', isPrimaryOwner: false, email: 'ananya.iyer@datastraw.ops' },
  { id: 'DS-1006', name: 'Karan Bedi', role: 'ACC Specialist', pod: 'Pod Alpha', brand: 'GlowCraft D2C', processes: ['ACC'], prefOff: 4, model: '365', status: 'Notice', isPrimaryOwner: false, email: 'karan.bedi@datastraw.ops' },
  { id: 'DS-1007', name: 'Meera Nair', role: 'Ops Associate', pod: 'Pod Alpha', brand: 'VelvetSkin Organics', processes: ['Order Mgmt'], prefOff: 1, model: 'DAILY_EX_HOL', status: 'Active', isPrimaryOwner: false, email: 'meera.nair@datastraw.ops' },
  { id: 'DS-1008', name: 'Siddharth Rao', role: 'Retention Specialist', pod: 'Pod Alpha', brand: 'GlowCraft D2C', processes: ['Retention'], prefOff: 6, model: '365', status: 'Active', isPrimaryOwner: false, email: 'siddharth.rao@datastraw.ops' },

  // Pod Bravo (7)
  { id: 'DS-1009', name: 'Sneha Nair', role: 'Pod Lead', pod: 'Pod Bravo', brand: 'AuraFit Athleisure', processes: ['CS', 'ACC'], prefOff: 0, model: '365', status: 'Active', isPrimaryOwner: true, email: 'sneha.nair@datastraw.ops' },
  { id: 'DS-1010', name: 'Arjun Kulkarni', role: 'Senior Specialist', pod: 'Pod Bravo', brand: 'AuraFit Athleisure', processes: ['CS', 'NDR'], prefOff: 2, model: '365', status: 'Active', isPrimaryOwner: false, email: 'arjun.kulkarni@datastraw.ops', backupForBrand: 'Kinetix Gear' },
  { id: 'DS-1011', name: 'Pooja Deshmukh', role: 'Retention Specialist', pod: 'Pod Bravo', brand: 'AuraFit Athleisure', processes: ['Retention', 'Order Mgmt'], prefOff: 4, model: '365', status: 'Active', isPrimaryOwner: false, email: 'pooja.deshmukh@datastraw.ops' },
  { id: 'DS-1012', name: 'Nikhil Bansal', role: 'Brand Owner', pod: 'Pod Bravo', brand: 'Kinetix Gear', processes: ['CS', 'NDR', 'ACC'], prefOff: 0, model: 'MON_SAT_EX_HOL', status: 'Active', isPrimaryOwner: true, email: 'nikhil.bansal@datastraw.ops' },
  { id: 'DS-1013', name: 'Tanvi Saxena', role: 'Ops Associate', pod: 'Pod Bravo', brand: 'Kinetix Gear', processes: ['Order Mgmt'], prefOff: 0, model: 'MON_SAT_EX_HOL', status: 'Active', isPrimaryOwner: false, email: 'tanvi.saxena@datastraw.ops' },
  { id: 'DS-1014', name: 'Devansh Shah', role: 'NDR Analyst', pod: 'Pod Bravo', brand: 'AuraFit Athleisure', processes: ['NDR'], prefOff: 1, model: '365', status: 'Active', isPrimaryOwner: false, email: 'devansh.shah@datastraw.ops' },
  { id: 'DS-1015', name: 'Ishita Roy', role: 'Retention Specialist', pod: 'Pod Bravo', brand: 'Kinetix Gear', processes: ['Retention'], prefOff: 0, model: 'MON_SAT_EX_HOL', status: 'Notice', isPrimaryOwner: false, email: 'ishita.roy@datastraw.ops' },

  // Pod Charlie (6)
  { id: 'DS-1016', name: 'Pranav Menon', role: 'Pod Lead', pod: 'Pod Charlie', brand: 'PureBite Nutrition', processes: ['CS', 'Retention'], prefOff: 3, model: '365', status: 'Active', isPrimaryOwner: true, email: 'pranav.menon@datastraw.ops' },
  { id: 'DS-1017', name: 'Kavya Hegde', role: 'Senior Specialist', pod: 'Pod Charlie', brand: 'PureBite Nutrition', processes: ['ACC', 'NDR'], prefOff: 5, model: '365', status: 'Active', isPrimaryOwner: false, email: 'kavya.hegde@datastraw.ops', backupForBrand: 'UrbanBrew Coffee' },
  { id: 'DS-1018', name: 'Aditya Tiwari', role: 'Ops Associate', pod: 'Pod Charlie', brand: 'PureBite Nutrition', processes: ['Order Mgmt'], prefOff: 1, model: '365', status: 'Active', isPrimaryOwner: false, email: 'aditya.tiwari@datastraw.ops' },
  { id: 'DS-1019', name: 'Neha Chawla', role: 'Brand Owner', pod: 'Pod Charlie', brand: 'UrbanBrew Coffee', processes: ['CS', 'ACC', 'NDR'], prefOff: 0, model: 'DAILY_EX_HOL', status: 'Active', isPrimaryOwner: true, email: 'neha.chawla@datastraw.ops' },
  { id: 'DS-1020', name: 'Harsh Vardhan', role: 'Ops Associate', pod: 'Pod Charlie', brand: 'UrbanBrew Coffee', processes: ['Order Mgmt'], prefOff: 6, model: 'DAILY_EX_HOL', status: 'Active', isPrimaryOwner: false, email: 'harsh.vardhan@datastraw.ops' },
  { id: 'DS-1021', name: 'Simran Kaur', role: 'CS Specialist', pod: 'Pod Charlie', brand: 'PureBite Nutrition', processes: ['CS'], prefOff: 2, model: '365', status: 'Active', isPrimaryOwner: false, email: 'simran.kaur@datastraw.ops' },

  // Pod Delta (6)
  { id: 'DS-1022', name: 'Kabir Verma', role: 'Pod Lead', pod: 'Pod Delta', brand: 'NestCraft Home', processes: ['CS', 'NDR', 'Order Mgmt'], prefOff: 0, model: 'MON_SAT_EX_HOL', status: 'Active', isPrimaryOwner: true, email: 'kabir.verma@datastraw.ops' },
  { id: 'DS-1023', name: 'Shreya Ghosh', role: 'Brand Owner', pod: 'Pod Delta', brand: 'LumaPet Care', processes: ['CS', 'ACC', 'Retention'], prefOff: 0, model: 'DAILY_EX_HOL', status: 'Active', isPrimaryOwner: true, email: 'shreya.ghosh@datastraw.ops', backupForBrand: 'NestCraft Home' },
  { id: 'DS-1024', name: 'Manish Pandey', role: 'ACC Specialist', pod: 'Pod Delta', brand: 'NestCraft Home', processes: ['ACC'], prefOff: 0, model: 'MON_SAT_EX_HOL', status: 'Active', isPrimaryOwner: false, email: 'manish.pandey@datastraw.ops' },
  { id: 'DS-1025', name: 'Ritika Jain', role: 'Ops Associate', pod: 'Pod Delta', brand: 'LumaPet Care', processes: ['Order Mgmt'], prefOff: 4, model: 'DAILY_EX_HOL', status: 'Active', isPrimaryOwner: false, email: 'ritika.jain@datastraw.ops' },
  { id: 'DS-1026', name: 'Varun Chopra', role: 'Retention Specialist', pod: 'Pod Delta', brand: 'NestCraft Home', processes: ['Retention'], prefOff: 0, model: 'MON_SAT_EX_HOL', status: 'Active', isPrimaryOwner: false, email: 'varun.chopra@datastraw.ops' },
  { id: 'DS-1027', name: 'Sanya Mirza', role: 'NDR Analyst', pod: 'Pod Delta', brand: 'LumaPet Care', processes: ['NDR'], prefOff: 2, model: 'DAILY_EX_HOL', status: 'Active', isPrimaryOwner: false, email: 'sanya.mirza@datastraw.ops' },

  // Pod Echo (5)
  { id: 'DS-1028', name: 'Omkar Kulkarni', role: 'Pod Lead', pod: 'Pod Echo', brand: 'VoltEdge Audio', processes: ['CS', 'NDR', 'ACC'], prefOff: 0, model: '365', status: 'Active', isPrimaryOwner: true, email: 'omkar.kulkarni@datastraw.ops' },
  { id: 'DS-1029', name: 'Tara Krishnan', role: 'Brand Owner', pod: 'Pod Echo', brand: 'Verve Eyewear', processes: ['CS', 'Retention', 'Order Mgmt'], prefOff: 0, model: 'MON_SAT_EX_HOL', status: 'Active', isPrimaryOwner: true, email: 'tara.krishnan@datastraw.ops' },
  { id: 'DS-1030', name: 'Yashwant Singh', role: 'Ops Associate', pod: 'Pod Echo', brand: 'VoltEdge Audio', processes: ['Order Mgmt'], prefOff: 3, model: '365', status: 'Active', isPrimaryOwner: false, email: 'yashwant.singh@datastraw.ops' },
  { id: 'DS-1031', name: 'Nandini Bose', role: 'ACC Specialist', pod: 'Pod Echo', brand: 'Verve Eyewear', processes: ['ACC'], prefOff: 0, model: 'MON_SAT_EX_HOL', status: 'Active', isPrimaryOwner: false, email: 'nandini.bose@datastraw.ops', backupForBrand: 'VoltEdge Audio' },
  { id: 'DS-1032', name: 'Kunal Deshpande', role: 'Retention Specialist', pod: 'Pod Echo', brand: 'VoltEdge Audio', processes: ['Retention'], prefOff: 5, model: '365', status: 'Active', isPrimaryOwner: false, email: 'kunal.deshpande@datastraw.ops' },
];

export const SEED_LEAVES: LeaveRequest[] = [
  {
    id: 'lv-101',
    employeeId: 'DS-1001',
    month: '2026-12',
    days: [24, 25, 26],
    type: 'Planned Leave',
    status: 'Approved',
    reason: 'Year-end family travel',
    requestedOn: '2026-11-28',
  },
  {
    id: 'lv-102',
    employeeId: 'DS-1009',
    month: '2026-12',
    days: [26, 27],
    type: 'Casual Leave',
    status: 'Approved',
    reason: 'Weekend wedding out of town',
    requestedOn: '2026-12-02',
    coveredById: 'DS-1010',
  },
  {
    id: 'lv-103',
    employeeId: 'DS-1022',
    month: '2026-12',
    days: [28],
    type: 'Planned Leave',
    status: 'Approved',
    reason: 'Personal appointment',
    requestedOn: '2026-12-05',
  },
  {
    id: 'lv-104',
    employeeId: 'DS-1005',
    month: '2026-12',
    days: [11],
    type: 'Sick Leave',
    status: 'Approved',
    reason: 'Medical rest day',
    requestedOn: '2026-12-10',
  },
  {
    id: 'lv-105',
    employeeId: 'DS-1013',
    month: '2026-12',
    days: [18],
    type: 'Casual Leave',
    status: 'Approved',
    reason: 'Home maintenance visit',
    requestedOn: '2026-12-08',
  },
  {
    id: 'lv-106',
    employeeId: 'DS-1017',
    month: '2026-12',
    days: [12],
    type: 'Casual Leave',
    status: 'Approved',
    reason: 'Family function',
    requestedOn: '2026-12-01',
  },
  {
    id: 'lv-107',
    employeeId: 'DS-1025',
    month: '2026-12',
    days: [5],
    type: 'Sick Leave',
    status: 'Approved',
    reason: 'Dental procedure recovery',
    requestedOn: '2026-12-03',
  },
  {
    id: 'lv-108',
    employeeId: 'DS-1030',
    month: '2026-12',
    days: [19],
    type: 'Planned Leave',
    status: 'Approved',
    reason: 'Short trip',
    requestedOn: '2026-12-04',
  },
  {
    id: 'lv-109',
    employeeId: 'DS-1028',
    month: '2026-12',
    days: [30],
    type: 'Casual Leave',
    status: 'Approved',
    reason: 'Year-end personal errand',
    requestedOn: '2026-12-12',
  },
  {
    id: 'lv-110',
    employeeId: 'DS-1014',
    month: '2026-12',
    days: [29, 30],
    type: 'Planned Leave',
    status: 'Pending',
    reason: 'New Year travel request',
    requestedOn: '2026-12-19',
  },
  {
    id: 'lv-111',
    employeeId: 'DS-1020',
    month: '2027-01',
    days: [8, 9],
    type: 'Planned Leave',
    status: 'Pending',
    reason: 'Family celebration',
    requestedOn: '2026-12-20',
  },
  {
    id: 'lv-112',
    employeeId: 'DS-1002',
    month: '2027-01',
    days: [14],
    type: 'Casual Leave',
    status: 'Approved',
    reason: 'Festival observance',
    requestedOn: '2026-12-16',
  },
];

export const SEED_HOLIDAYS: Holiday[] = [
  {
    id: 'hol-1',
    name: 'Foundation Day',
    month: '2026-11',
    day: 1,
    region: 'Regional',
    appliesTo: ['MON_SAT_EX_HOL'],
  },
  {
    id: 'hol-2',
    name: 'Festival of Lights',
    month: '2026-11',
    day: 8,
    region: 'National',
    appliesTo: ['DAILY_EX_HOL', 'MON_SAT_EX_HOL'],
  },
  {
    id: 'hol-3',
    name: 'Christmas Day',
    month: '2026-12',
    day: 25,
    region: 'National',
    appliesTo: ['DAILY_EX_HOL', 'MON_SAT_EX_HOL'],
  },
  {
    id: 'hol-4',
    name: "New Year's Day",
    month: '2027-01',
    day: 1,
    region: 'National',
    appliesTo: ['DAILY_EX_HOL', 'MON_SAT_EX_HOL'],
  },
  {
    id: 'hol-5',
    name: 'Republic Day',
    month: '2027-01',
    day: 26,
    region: 'National',
    appliesTo: ['DAILY_EX_HOL', 'MON_SAT_EX_HOL'],
  },
];

export const SEED_RULES: CoverageRule[] = [
  {
    id: 'rule-leave-lock',
    name: 'Block shifts on approved leave',
    description: 'Never schedule an employee as Working (W) on a day with an approved leave request.',
    enabled: true,
    category: 'Compliance',
  },
  {
    id: 'rule-holiday-respect',
    name: 'Honor brand holiday calendars',
    description: 'Automatically assign Holiday (H) for Daily ex. Hol and Sun & Hol Off brands on observed holidays.',
    enabled: true,
    category: 'Holidays',
  },
  {
    id: 'rule-sunday-off',
    name: 'Fixed Sunday off for Mon–Sat brands',
    description: 'Assign Weekly Off (WO) every Sunday for employees aligned to Sun & Hol Off brand schedules.',
    enabled: true,
    category: 'Staffing',
  },
  {
    id: 'rule-pref-wo',
    name: 'Respect preferred weekly off day',
    description: 'Distribute weekly offs fairly while honoring each specialist’s preferred off day whenever coverage permits.',
    enabled: true,
    category: 'Fairness',
  },
  {
    id: 'rule-comp-off',
    name: 'Auto-credit Comp Off for 365 holiday work',
    description: 'Grant a compensatory off (CO) in the following week when a 365-day team member works on a national holiday.',
    enabled: true,
    category: 'Holidays',
    thresholdLabel: 'Window',
    thresholdValue: 7,
  },
  {
    id: 'rule-single-backup',
    name: 'Flag unbacked single-owner leave',
    description: 'Raise a critical conflict whenever a single-owner brand’s primary specialist is on leave without a cross-pod backup.',
    enabled: true,
    category: 'Staffing',
    thresholdLabel: 'Min Coverage',
    thresholdValue: 95,
  },
];

export const SEED_ACTIVITIES: ActivityLog[] = [
  {
    id: 'act-1',
    icon: 'sparkles',
    highlight: 'Dec 2026 Draft v3',
    detail: 'generated by Rohan Malhotra (812 shifts)',
    timestamp: '2 hours ago',
  },
  {
    id: 'act-2',
    icon: 'verified',
    highlight: 'AuraFit Athleisure',
    detail: "maintained 100% coverage during Sneha's leave",
    timestamp: '5 hours ago',
  },
  {
    id: 'act-3',
    icon: 'event_busy',
    highlight: 'Christmas Holiday (25 Dec)',
    detail: 'applied to 6 non-365 brands',
    timestamp: 'Yesterday',
  },
];

export const SEED_SETTINGS: WorkspaceSettings = {
  organizationName: 'DataStraw',
  managerName: 'Rohan Malhotra',
  managerRole: 'Operations Manager',
  defaultMonth: '2026-12',
  weekStartsOn: 'Monday',
  includeProcessesInCsv: true,
  autoValidateOnOverride: true,
  notifyOnConflict: true,
  notifyOnLeaveApproval: true,
};
