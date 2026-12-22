export type Priority = 'critical' | 'high' | 'medium' | 'low';
export type Phase = 'planning' | 'assessment' | 'reporting' | 'closed' | 'partnership';

export interface Engagement {
  id: string;
  clientName: string;
  engagementName: string;
  phase: Phase;
  progress: number;
  deadline: string;
  frameworks: string[];
  notes: string;
  hasPartner?: boolean;
  partnerName?: string;
}

export type ConnectionType = 'client' | 'colleague';
export type ClientStatus = 'engaging' | 'potential';
export type ColleagueStatus = 'current' | 'past';

export interface Connection {
  id: string;
  name: string;
  role?: string;
  email?: string;
  companyPhone?: string;
  mobilePhone?: string;
  company: string;           // company where you knew them
  type: ConnectionType;
  clientStatus?: ClientStatus;
  colleagueStatus?: ColleagueStatus;
  hasLeft?: boolean;         // true = no longer at `company`
  newCompany?: string;       // empty = unknown
  newRole?: string;
  notes?: string;
}

export interface Task {
  id: string;
  engagementId?: string;
  title: string;
  priority: Priority;
  dueDate: string;
  done: boolean;
}

export interface Deliverable {
  id: string;
  engagementId: string;
  title: string;
  dueDate: string;
  done: boolean;
}

export interface CpdEntry {
  id: string;
  title: string;
  provider: string;
  date: string;
  hours: number;
  category: string;
  certIds?: string[];   // certifications this CPD entry counts toward
}

export type MeetingMode = 'online' | 'offline';
export type MeetingApp = 'Zoom' | 'Teams' | 'Google Meet' | 'Webex' | 'Other';

export interface CalendarEvent {
  id: string;
  title: string;
  date: string;       // YYYY-MM-DD
  time: string;       // HH:MM
  endTime?: string;
  mode: MeetingMode;
  meetingApp?: MeetingApp;
  meetingLink?: string;
  location?: string;
  notes?: string;
  engagementId?: string;
}

export type LeaveType = 'AL' | 'BL' | 'NPL' | 'CL' | string;

export interface LeaveBalance {
  id: string;
  year: number;
  type: LeaveType;
  entitled: number;
  used: number;
}

export interface LeaveRecord {
  id: string;
  type: LeaveType;
  startDate: string;
  endDate: string;
  days: number;
  notes?: string;
}


export interface TimesheetEntry {
  id: string;
  jobId: string;
  engagementId: string;
  assignedHours: number;
  filledDays: number;
}

export type CertStatus = 'planned' | 'studying' | 'exam_booked' | 'active' | 'past';
export type RenewalMethod = 'cpe' | 'exam' | 'none';
export type FeePeriod = 'yearly' | '2years' | '3years' | 'onetime' | 'custom';
export type PastReason = 'lapsed' | 'expired' | 'retired';

export interface CertPayment {
  id: string;
  label: string;               // e.g. "2026" or "Exam"
  amount: number;
  currency?: string;           // e.g. "HKD", "USD". Missing = HKD  
  kind?: 'membership' | 'exam'; // missing = membership
  dueDate?: string;
  paidDate?: string;           // date paid (for an exam fee: the exam date or payment date)
  claimOpensOn?: string;       // optional override; default is 1 year after paidDate
  claimSubmittedDate?: string; // set when you submit the claim to your company
  reimbursedDate?: string;     // set when the money comes back
}

export interface Certification {
  id: string;
  name: string;                // e.g. CISA
  fullName?: string;           // e.g. Certified Information Systems Auditor
  issuer: string;              // e.g. ISACA
  certNumber?: string;
  status: CertStatus;

  // Planned / studying / exam booked
  targetExamDate?: string;
  examFee?: number;
  examFeeCurrency?: string;
  examFeeClaimable?: boolean;

  // Active
  earnedDate?: string;
  renewalMethod: RenewalMethod;
  cycleYears?: number;
  cycleStart?: string;
  cycleEnd?: string;
  cpeRequired?: number;        // hours needed per cycle
  cpeMinPerYear?: number;      // optional yearly minimum

  // Membership fee
  feeAmount?: number;
  feeCurrency?: string;
  feePeriod?: FeePeriod;
  feeCustomMonths?: number;
  feeClaimable?: boolean;
  nextFeeDue?: string;
  payments: CertPayment[];

  // Past
  pastReason?: PastReason;
  pastDate?: string;

  notes?: string;
  link?: string;
}