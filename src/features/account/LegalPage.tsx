import { FileText, Scale, ShieldCheck } from 'lucide-react';
import { Callout } from '@/components/shared/states';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/menus';
import { useUrlState } from '@/hooks';

/**
 * Internal policies for people who use the SPACZ admin console. DRAFT: written from what the console
 * actually does; have them reviewed by legal counsel before relying on them. The student- and
 * partner-facing policies belong in those apps and on the website.
 */
const LAST_UPDATED = '24 November 2026';

const PRIVACY: { h: string; p: string[] }[] = [
  {
    h: 'What this console shows you',
    p: [
      'Administrators can see personal data of students, partners and other admins: names, email addresses, phone numbers, city, exam choices, bookings, payment records and partner payout details (UPI IDs and bank account numbers).',
      'You may access this data only to run SPACZ: reviewing partners and study halls, resolving bookings and payments, paying out withdrawals and answering support requests.',
    ],
  },
  {
    h: 'What is recorded about you',
    p: [
      'Every sign-in and every administrative action (approvals, rejections, suspensions, payment-setting changes, payout updates, offers, announcements) is written to the audit log with your account, time, IP address and browser.',
      'Your session refresh token is stored in this browser so a reload keeps you signed in; signing out revokes it on the server.',
    ],
  },
  {
    h: 'Handling personal and payment data',
    p: [
      'Do not copy personal data out of the console except for the purpose you opened it for. Exported CSV reports contain personal and financial data: store them only on company devices and delete them when no longer needed.',
      'Payment gateway secrets are encrypted at rest and never shown after saving. Never paste them into chat, email or tickets.',
      'Payout bank details are shown in full only so you can send the money. Do not store them anywhere else.',
    ],
  },
  {
    h: 'Retention and requests',
    p: [
      'Bookings, transactions and audit records are kept for accounting and dispute resolution. Requests from a student or partner to see, correct or delete their data must be forwarded to the SPACZ data-protection contact rather than handled ad hoc.',
    ],
  },
];

const TERMS: { h: string; p: string[] }[] = [
  {
    h: 'Who may use the console',
    p: [
      'Only people given an ADMIN account by SPACZ. Accounts are personal: never share your password or let someone else use your session. Non-admin accounts are signed out automatically.',
    ],
  },
  {
    h: 'Acceptable use',
    p: [
      'Act on accounts, halls, bookings and payments only as part of your job and in line with SPACZ policies. Give a truthful reason when rejecting, suspending, confirming a booking manually or rejecting a withdrawal: partners and students see these reasons.',
      'Mark a withdrawal paid only after the transfer has actually gone through, with the bank’s UTR or UPI reference.',
      'Announcements and offers reach real students and partners immediately and cannot be recalled. Check them before sending.',
    ],
  },
  {
    h: 'Security',
    p: [
      'Use a strong, unique password, sign out on shared computers, and report a suspected compromise of your account or of payment credentials immediately so they can be rotated.',
    ],
  },
  {
    h: 'Consequences',
    p: ['Misuse of the console or of the data in it may lead to suspension of your account and other action under your agreement with SPACZ.'],
  },
];

function PolicyBody({ sections }: { sections: { h: string; p: string[] }[] }) {
  return (
    <div className="space-y-6">
      {sections.map((s, i) => (
        <section key={s.h} className="space-y-2">
          <h3 className="font-semibold">
            {i + 1}. {s.h}
          </h3>
          {s.p.map((p) => (
            <p key={p.slice(0, 40)} className="text-sm leading-relaxed text-muted-foreground">
              {p}
            </p>
          ))}
        </section>
      ))}
    </div>
  );
}

export default function LegalPage() {
  const url = useUrlState();
  const tab = url.getEnum('doc', ['privacy', 'terms'], 'privacy')!;
  return (
    <div className="space-y-6">
      <Callout tone="warning" icon={<Scale className="text-amber-600" />} title="Draft for review">
        These internal policies describe how the admin console handles data. Have them reviewed by legal counsel before relying on them. Student and partner policies live in
        those apps.
      </Callout>
      <Tabs value={tab} onValueChange={(t) => url.set({ doc: t === 'privacy' ? undefined : t }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="privacy">
            <ShieldCheck className="size-4" /> Privacy policy
          </TabsTrigger>
          <TabsTrigger value="terms">
            <FileText className="size-4" /> Terms of use
          </TabsTrigger>
        </TabsList>
        <TabsContent value="privacy" className="mt-6">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Admin console privacy policy</CardTitle>
                <CardDescription>Last updated {LAST_UPDATED}</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <PolicyBody sections={PRIVACY} />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="terms" className="mt-6">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Admin console terms of use</CardTitle>
                <CardDescription>Last updated {LAST_UPDATED}</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <PolicyBody sections={TERMS} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
