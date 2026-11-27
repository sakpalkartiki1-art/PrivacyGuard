import type { SampleDataset } from '../../types/privacy';

export const SAMPLE_DATASETS: SampleDataset[] = [
  {
    id: 'support-escalation',
    title: 'Customer Support Ticket',
    description: 'Billing escalation note with email, phone, card candidate, PAN, and IPv4 address.',
    format: 'text',
    content: `Subject: Urgent Refund Request — Duplicate Charge on Order #ORD-88412

Hi Billing Support,
I am writing on behalf of Priya Sharma (priya.sharma@fintech-corp.in). Earlier today, a duplicate transaction appeared on her Visa card 4532 0151 1283 0366 during checkout from IP 192.168.42.118.

Please verify her KYC reference before issuing the reversal:
- Primary Email: priya.sharma@fintech-corp.in
- Backup Contact: +91 98765 43210 or (415) 555-0192
- PAN Reference: ABCPK4829M
- Aadhaar ID: 2345 6789 0123

Note: The invalid test sequence 4532 0151 1283 0367 in our QA log should NOT trigger a card match because its Luhn checksum is invalid. Please reply to priya.sharma@fintech-corp.in once resolved.`,
  },
  {
    id: 'incident-log',
    title: 'Engineering Incident Prompt',
    description: 'Production error trace prepared for LLM root-cause analysis.',
    format: 'text',
    content: `[2026-11-26 14:22:09 UTC] WARN PaymentGatewayTimeout
Caller: ops-oncall@northstar-payments.io
Client IP: 203.0.113.44 -> Upstream Gateway: 10.24.8.19
Customer Callback: +1-415-555-0148
Fallback Card Token Check: 5425-2334-3010-9903 (declined upstream)
Escalated to: rahul.verma@northstar-payments.io (+91-98201-44510)
Please summarize the root cause without referencing customer identities.`,
  },
  {
    id: 'kyc-csv',
    title: 'KYC Onboarding Export (CSV)',
    description: '4-column customer onboarding CSV containing emails, phones, PANs, and Aadhaar IDs.',
    format: 'csv',
    content: `Customer Name,Email,Phone,PAN,Aadhaar,Card On File
Ananya Rao,ananya.rao@horizon.co.in,+91 98111 22334,AABCR1928K,3456 7890 1234,4532 0151 1283 0366
Marcus Vance,m.vance@apexventures.com,(415) 555-0188,BGHPV7721Q,999941128427,5425 2334 3010 9903
Elena Rostova,elena@nordicbank.eu,+44 20 7946 0958,CDFPK8842L,4567-8901-2345,3782 8224 6310 005`,
  },
];
