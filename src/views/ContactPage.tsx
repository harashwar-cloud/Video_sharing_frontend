import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Check, ChevronDown, Copy, Mail, MessageSquare, Send } from 'lucide-react';
import { PublicLayout } from '../components/PublicLayout';
import { PlaceholderValue } from '../components/PlaceholderValue';
import { isPlaceholderValue, siteInfo } from '../config/siteInfo';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { Button } from '../components/ui';

interface ContactFormValues {
  name: string;
  email: string;
  subject: string;
  message: string;
}

type ContactField = keyof ContactFormValues;

const INITIAL_VALUES: ContactFormValues = {
  name: '',
  email: '',
  subject: '',
  message: '',
};

const CONTACT_FAQ: Array<{ q: string; a: string }> = [
  {
    q: 'How do I join a private password-protected watch room?',
    a: 'Open Watch Together from the sidebar or visit the room link shared by the host. When prompted, enter the room password supplied by the creator.',
  },
  {
    q: 'Why is Google Sign-In separate from connecting Google Drive?',
    a: 'Google Sign-In authenticates your Movbee account identity only. Google Drive read-only access requires explicit permission in Profile & Settings so Movbee can list or stream your videos safely.',
  },
  {
    q: 'What video formats are supported for upload?',
    a: 'Movbee validates uploads for browser-compatible MP4, WebM, OGG, MOV, M4V, and MKV files up to 500 MB per upload.',
  },
  {
    q: 'How quickly does support respond?',
    a: `Inquiries sent to our support inbox are typically answered within ${siteInfo.responseTime}.`,
  },
];

function validateField(field: ContactField, raw: string): string {
  const val = raw.trim();
  if (field === 'name') {
    if (!val) return 'Please enter your name.';
    if (val.length < 2) return 'Name should be at least 2 characters.';
    if (val.length > 100) return 'Name must be 100 characters or fewer.';
  }
  if (field === 'email') {
    if (!val) return 'Please enter your email address.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val)) return 'Please enter a valid email address.';
  }
  if (field === 'subject') {
    if (!val) return 'Please enter a subject.';
    if (val.length < 3) return 'Subject should be at least 3 characters.';
    if (val.length > 150) return 'Subject must be 150 characters or fewer.';
  }
  if (field === 'message') {
    if (!val) return 'Please describe how we can help.';
    if (val.length < 10) return 'Message should be at least 10 characters.';
    if (val.length > 2000) return 'Message must be 2000 characters or fewer.';
  }
  return '';
}

export const ContactPage: React.FC = () => {
  usePageMetadata({
    title: 'Contact Us | Movbee',
    description:
      'Contact Movbee support for technical help, room access questions, privacy requests, or copyright notices.',
  });

  const [values, setValues] = useState<ContactFormValues>(INITIAL_VALUES);
  const [touched, setTouched] = useState<Record<ContactField, boolean>>({
    name: false,
    email: false,
    subject: false,
    message: false,
  });
  const [submittedAttempt, setSubmittedAttempt] = useState(false);
  const [validatedSubmission, setValidatedSubmission] = useState<ContactFormValues | null>(null);
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const nameRef = useRef<HTMLInputElement | null>(null);
  const emailRef = useRef<HTMLInputElement | null>(null);
  const subjectRef = useRef<HTMLInputElement | null>(null);
  const messageRef = useRef<HTMLTextAreaElement | null>(null);

  const errors: Record<ContactField, string> = {
    name: validateField('name', values.name),
    email: validateField('email', values.email),
    subject: validateField('subject', values.subject),
    message: validateField('message', values.message),
  };

  const showFieldError = (field: ContactField) =>
    Boolean((touched[field] || submittedAttempt) && errors[field]);

  const handleChange = (field: ContactField, nextValue: string) => {
    setValues((prev) => ({ ...prev, [field]: nextValue }));
  };

  const handleBlur = (field: ContactField) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittedAttempt(true);
    setTouched({ name: true, email: true, subject: true, message: true });

    const fieldOrder: Array<{
      field: ContactField;
      ref: React.RefObject<HTMLInputElement | HTMLTextAreaElement | null>;
    }> = [
      { field: 'name', ref: nameRef },
      { field: 'email', ref: emailRef },
      { field: 'subject', ref: subjectRef },
      { field: 'message', ref: messageRef },
    ];

    const firstInvalid = fieldOrder.find(({ field }) => Boolean(errors[field]));
    if (firstInvalid) {
      firstInvalid.ref.current?.focus();
      setLiveAnnouncement(`Validation error: ${errors[firstInvalid.field]}`);
      return;
    }

    setValidatedSubmission({
      name: values.name.trim(),
      email: values.email.trim(),
      subject: values.subject.trim(),
      message: values.message.trim(),
    });
    setLiveAnnouncement('Your support message is prepared below.');
  };

  const handleCopyPreparedMessage = async () => {
    if (!validatedSubmission) return;
    const text = [
      `Name: ${validatedSubmission.name}`,
      `Email: ${validatedSubmission.email}`,
      `Subject: ${validatedSubmission.subject}`,
      '',
      validatedSubmission.message,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPayload(true);
      window.setTimeout(() => setCopiedPayload(false), 2500);
    } catch {
      setCopiedPayload(false);
    }
  };

  const handleReset = () => {
    setValues(INITIAL_VALUES);
    setTouched({ name: false, email: false, subject: false, message: false });
    setSubmittedAttempt(false);
    setValidatedSubmission(null);
    setCopiedPayload(false);
    setLiveAnnouncement('');
  };

  const supportConfigured = !isPlaceholderValue(siteInfo.supportEmail);

  const inputBase =
    'w-full min-h-[42px] px-3.5 py-2 text-sm bg-[var(--mb-bg-input)] border rounded-lg text-[var(--mb-text-primary)] placeholder:text-[var(--mb-text-placeholder)] focus:outline-none transition-colors';

  return (
    <PublicLayout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-14">
        <header className="space-y-3 max-w-2xl pb-6 border-b border-[var(--mb-border-subtle)]">
          <p className="text-xs font-medium text-[var(--mb-accent-primary)]">Contact &amp; Support</p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--mb-text-primary)]">
            Get in touch with Movbee
          </h1>
          <p className="text-sm sm:text-base text-[var(--mb-text-secondary)] leading-relaxed">
            Questions about rooms, playback sync, privacy requests, or legal notices? Reach out directly
            or use the support form below.
          </p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Direct Channels */}
          <aside aria-label="Direct contact information" className="lg:col-span-4 space-y-4">
            <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[var(--mb-text-primary)] flex items-center gap-2">
                <Mail className="w-4 h-4 text-[var(--mb-text-secondary)]" strokeWidth={1.75} aria-hidden="true" />
                Direct Channels
              </h2>

              <div className="space-y-3 text-sm">
                <div className="p-3 rounded-lg bg-[var(--mb-bg-muted)] border border-[var(--mb-border-subtle)] space-y-1">
                  <p className="text-xs font-medium text-[var(--mb-text-muted)]">General Support</p>
                  <p className="text-xs sm:text-sm text-[var(--mb-text-primary)] break-all">
                    <PlaceholderValue value={siteInfo.supportEmail} asEmail />
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-[var(--mb-bg-muted)] border border-[var(--mb-border-subtle)] space-y-1">
                  <p className="text-xs font-medium text-[var(--mb-text-muted)]">Privacy Requests</p>
                  <p className="text-xs sm:text-sm text-[var(--mb-text-primary)] break-all">
                    <PlaceholderValue value={siteInfo.privacyEmail} asEmail />
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-[var(--mb-bg-muted)] border border-[var(--mb-border-subtle)] space-y-1">
                  <p className="text-xs font-medium text-[var(--mb-text-muted)]">Copyright Notices</p>
                  <p className="text-xs sm:text-sm text-[var(--mb-text-primary)] break-all">
                    <PlaceholderValue value={siteInfo.copyrightEmail} asEmail />
                  </p>
                </div>
              </div>

              <p className="text-xs text-[var(--mb-text-muted)]">
                Operated by <PlaceholderValue value={siteInfo.operatorName} />. Response time:{' '}
                <PlaceholderValue value={siteInfo.responseTime} />.
              </p>
            </div>

            <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 space-y-2 text-xs text-[var(--mb-text-muted)]">
              <p className="font-semibold text-[var(--mb-text-primary)]">Looking for troubleshooting steps?</p>
              <p>
                Visit the{' '}
                <Link to="/support" className="text-[var(--mb-accent-control)] hover:underline">
                  Help Center
                </Link>{' '}
                or review our{' '}
                <Link to="/privacy-policy" className="text-[var(--mb-accent-control)] hover:underline">
                  Privacy Policy
                </Link>
                .
              </p>
            </div>
          </aside>

          {/* Support Form */}
          <section
            aria-labelledby="contact-form-heading"
            className="lg:col-span-8 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 space-y-5"
          >
            <div className="space-y-1">
              <h2
                id="contact-form-heading"
                className="text-lg font-semibold text-[var(--mb-text-primary)] flex items-center gap-2"
              >
                <MessageSquare className="w-4 h-4 text-[var(--mb-accent-primary)]" strokeWidth={1.75} aria-hidden="true" />
                Support Request
              </h2>
              <p className="text-xs text-[var(--mb-text-muted)]">
                Validate and format your message below to send via email or copy to clipboard.
              </p>
            </div>

            <div aria-live="polite" className="visually-hidden">
              {liveAnnouncement}
            </div>

            {validatedSubmission ? (
              <div className="space-y-5">
                <div className="p-4 rounded-lg bg-[var(--mb-status-success-bg)] border border-[var(--mb-status-success-border)] space-y-1">
                  <h3 className="text-sm font-semibold text-[var(--mb-status-success)]">
                    Support request ready to send
                  </h3>
                  <p className="text-xs text-[var(--mb-text-secondary)]">
                    Your details are formatted below. Open your email client or copy the message directly.
                  </p>
                </div>

                <dl className="p-4 rounded-lg bg-[var(--mb-bg-muted)] border border-[var(--mb-border-subtle)] space-y-2.5 text-sm">
                  <div>
                    <dt className="text-xs font-medium text-[var(--mb-text-muted)]">Name</dt>
                    <dd className="text-[var(--mb-text-primary)]">{validatedSubmission.name}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-[var(--mb-text-muted)]">Email</dt>
                    <dd className="text-[var(--mb-text-primary)]">{validatedSubmission.email}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-[var(--mb-text-muted)]">Subject</dt>
                    <dd className="text-[var(--mb-text-primary)]">{validatedSubmission.subject}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium text-[var(--mb-text-muted)]">Message</dt>
                    <dd className="text-[var(--mb-text-secondary)] whitespace-pre-wrap">
                      {validatedSubmission.message}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-wrap gap-2.5">
                  {supportConfigured && (
                    <a
                      href={`mailto:${siteInfo.supportEmail}?subject=${encodeURIComponent(
                        validatedSubmission.subject
                      )}&body=${encodeURIComponent(
                        `From: ${validatedSubmission.name} (${validatedSubmission.email})\n\n${validatedSubmission.message}`
                      )}`}
                      className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-white text-xs font-medium transition-colors"
                    >
                      <Mail className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      Open in Email Client
                    </a>
                  )}
                  <Button type="button" variant="secondary" size="md" onClick={handleCopyPreparedMessage}>
                    {copiedPayload ? (
                      <>
                        <Check className="w-4 h-4 text-[var(--mb-status-success)]" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" aria-hidden="true" />
                        Copy Message
                      </>
                    )}
                  </Button>
                  <Button type="button" variant="ghost" size="md" onClick={handleReset}>
                    Edit
                  </Button>
                </div>
              </div>
            ) : (
              <form aria-labelledby="contact-form-heading" onSubmit={handleSubmit} noValidate className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="contact-name" className="block text-xs font-medium text-[var(--mb-text-primary)]">
                      Name
                    </label>
                    <input
                      ref={nameRef}
                      id="contact-name"
                      name="name"
                      type="text"
                      required
                      value={values.name}
                      onChange={(e) => handleChange('name', e.target.value)}
                      onBlur={() => handleBlur('name')}
                      aria-invalid={showFieldError('name') ? 'true' : 'false'}
                      placeholder="Your name"
                      className={`${inputBase} ${
                        showFieldError('name') ? 'border-[var(--mb-status-error)]' : 'border-[var(--mb-border-default)] focus:border-[var(--mb-accent-control)]'
                      }`}
                    />
                    {showFieldError('name') && (
                      <p className="text-xs text-[var(--mb-status-error)] flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        {errors.name}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="contact-email" className="block text-xs font-medium text-[var(--mb-text-primary)]">
                      Email
                    </label>
                    <input
                      ref={emailRef}
                      id="contact-email"
                      name="email"
                      type="email"
                      required
                      value={values.email}
                      onChange={(e) => handleChange('email', e.target.value)}
                      onBlur={() => handleBlur('email')}
                      aria-invalid={showFieldError('email') ? 'true' : 'false'}
                      placeholder="you@example.com"
                      className={`${inputBase} ${
                        showFieldError('email') ? 'border-[var(--mb-status-error)]' : 'border-[var(--mb-border-default)] focus:border-[var(--mb-accent-control)]'
                      }`}
                    />
                    {showFieldError('email') && (
                      <p className="text-xs text-[var(--mb-status-error)] flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        {errors.email}
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="contact-subject" className="block text-xs font-medium text-[var(--mb-text-primary)]">
                    Subject
                  </label>
                  <input
                    ref={subjectRef}
                    id="contact-subject"
                    name="subject"
                    type="text"
                    required
                    value={values.subject}
                    onChange={(e) => handleChange('subject', e.target.value)}
                    onBlur={() => handleBlur('subject')}
                    aria-invalid={showFieldError('subject') ? 'true' : 'false'}
                    placeholder="Question about room synchronization"
                    className={`${inputBase} ${
                      showFieldError('subject') ? 'border-[var(--mb-status-error)]' : 'border-[var(--mb-border-default)] focus:border-[var(--mb-accent-control)]'
                    }`}
                  />
                  {showFieldError('subject') && (
                    <p className="text-xs text-[var(--mb-status-error)] flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      {errors.subject}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="contact-message" className="block text-xs font-medium text-[var(--mb-text-primary)]">
                    Message
                  </label>
                  <textarea
                    ref={messageRef}
                    id="contact-message"
                    name="message"
                    required
                    rows={5}
                    value={values.message}
                    onChange={(e) => handleChange('message', e.target.value)}
                    onBlur={() => handleBlur('message')}
                    aria-invalid={showFieldError('message') ? 'true' : 'false'}
                    placeholder="Describe how we can help..."
                    className={`${inputBase} resize-y min-h-28 py-2.5 ${
                      showFieldError('message') ? 'border-[var(--mb-status-error)]' : 'border-[var(--mb-border-default)] focus:border-[var(--mb-accent-control)]'
                    }`}
                  />
                  {showFieldError('message') && (
                    <p className="text-xs text-[var(--mb-status-error)] flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      {errors.message}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <Button type="submit" variant="brand" size="md">
                    <Send className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    Prepare Message
                  </Button>
                  <Button type="button" variant="ghost" size="md" onClick={handleReset}>
                    Clear
                  </Button>
                </div>
              </form>
            )}
          </section>
        </div>

        {/* FAQ Section */}
        <section aria-labelledby="contact-faq-heading" className="space-y-4">
          <h2 id="contact-faq-heading" className="text-xl font-semibold text-[var(--mb-text-primary)]">
            Frequently Asked Questions
          </h2>
          <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] divide-y divide-[var(--mb-border-subtle)]">
            {CONTACT_FAQ.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left text-sm font-medium text-[var(--mb-text-primary)] hover:bg-[var(--mb-bg-elevated)]/50 transition-colors"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 text-[var(--mb-text-muted)] transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <p className="px-5 pb-4 text-sm text-[var(--mb-text-muted)] leading-relaxed">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </PublicLayout>
  );
};
