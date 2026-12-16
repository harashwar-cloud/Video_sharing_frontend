import React, { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Mail,
  MessageSquare,
  AlertCircle,
  Info,
  Copy,
  Check,
  Send,
  Shield,
  Clock,
} from 'lucide-react';
import { PublicLayout } from '../components/PublicLayout';
import { PlaceholderValue } from '../components/PlaceholderValue';
import { siteInfo, isPlaceholderValue } from '../config/siteInfo';
import { usePageMetadata } from '../hooks/usePageMetadata';

type FieldName = 'name' | 'email' | 'subject' | 'message';

interface ContactFormValues {
  name: string;
  email: string;
  subject: string;
  message: string;
}

const INITIAL_VALUES: ContactFormValues = {
  name: '',
  email: '',
  subject: '',
  message: '',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validateField(field: FieldName, value: string): string {
  const trimmed = value.trim();
  switch (field) {
    case 'name':
      if (!trimmed) return 'Please enter your name.';
      if (trimmed.length < 2) return 'Please enter at least 2 characters for your name.';
      return '';
    case 'email':
      if (!trimmed) return 'Please enter your email address.';
      if (!EMAIL_PATTERN.test(trimmed)) {
        return 'Enter an email address in the format you@example.com.';
      }
      return '';
    case 'subject':
      if (!trimmed) return 'Please enter a subject for your inquiry.';
      if (trimmed.length < 3) return 'Please enter at least 3 characters for the subject.';
      return '';
    case 'message':
      if (!trimmed) return 'Please enter your message.';
      if (trimmed.length < 10) {
        return 'Please enter at least 10 characters so we have enough context to help.';
      }
      return '';
  }
}

export const ContactPage: React.FC = () => {
  const [values, setValues] = useState<ContactFormValues>(INITIAL_VALUES);
  const [touched, setTouched] = useState<Record<FieldName, boolean>>({
    name: false,
    email: false,
    subject: false,
    message: false,
  });
  const [submittedAttempt, setSubmittedAttempt] = useState(false);
  const [validatedSubmission, setValidatedSubmission] = useState<ContactFormValues | null>(null);
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const announceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const subjectRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);

  usePageMetadata({
    title: validatedSubmission
      ? 'Inquiry Prepared — Contact Us | Movbee'
      : 'Contact Us | Movbee',
    description:
      'Reach out to Movbee for support, privacy requests, copyright notices, or general platform inquiries.',
  });

  useEffect(() => {
    return () => {
      if (announceTimerRef.current) clearTimeout(announceTimerRef.current);
    };
  }, []);

  const errors: Record<FieldName, string> = {
    name: validateField('name', values.name),
    email: validateField('email', values.email),
    subject: validateField('subject', values.subject),
    message: validateField('message', values.message),
  };

  const showFieldError = (field: FieldName) =>
    Boolean((touched[field] || submittedAttempt) && errors[field]);

  const queueAnnouncement = (text: string) => {
    if (announceTimerRef.current) clearTimeout(announceTimerRef.current);
    setLiveAnnouncement('');
    announceTimerRef.current = setTimeout(() => {
      setLiveAnnouncement(text);
    }, 350);
  };

  const handleChange = (field: FieldName, nextValue: string) => {
    setValues((prev) => ({ ...prev, [field]: nextValue }));
    if (touched[field] || submittedAttempt) {
      const nextErr = validateField(field, nextValue);
      if (!nextErr) {
        setLiveAnnouncement('');
      }
    }
  };

  const handleBlur = (field: FieldName, label: string) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const err = validateField(field, values[field]);
    if (err) {
      queueAnnouncement(`${label}: ${err}`);
    }
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmittedAttempt(true);
    setTouched({ name: true, email: true, subject: true, message: true });

    const fieldOrder: { field: FieldName; ref: React.RefObject<HTMLInputElement | HTMLTextAreaElement | null> }[] = [
      { field: 'name', ref: nameRef },
      { field: 'email', ref: emailRef },
      { field: 'subject', ref: subjectRef },
      { field: 'message', ref: messageRef },
    ];

    const firstInvalid = fieldOrder.find(({ field }) => Boolean(errors[field]));
    if (firstInvalid) {
      firstInvalid.ref.current?.focus();
      queueAnnouncement(`Form has validation errors. ${errors[firstInvalid.field]}`);
      return;
    }

    setValidatedSubmission({
      name: values.name.trim(),
      email: values.email.trim(),
      subject: values.subject.trim(),
      message: values.message.trim(),
    });
    setLiveAnnouncement(
      'Form validated. Note that backend message delivery is not yet connected, so no message was sent over the network.'
    );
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
      setTimeout(() => setCopiedPayload(false), 2500);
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

  return (
    <PublicLayout>
      <div className="max-w-6xl mx-auto px-6 py-12 sm:py-16 space-y-12">
        {/* Page Heading */}
        <header className="space-y-4 max-w-3xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--mb-accent-soft)] border border-[var(--mb-accent-control)]/25 text-[var(--mb-accent-control)] text-xs font-semibold">
            <Mail className="w-3.5 h-3.5" aria-hidden="true" />
            Contact Movbee
          </div>
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[var(--mb-text-primary)] leading-tight">
            Get in Touch
          </h1>
          <p className="text-base sm:text-lg text-[var(--mb-text-secondary)] leading-relaxed">
            Have questions about synchronized watch rooms, technical troubleshooting, privacy
            requests, or copyright inquiries? Reach out using the contact details or inquiry form
            below.
          </p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Email & Direct Channels */}
          <aside aria-label="Direct contact information" className="lg:col-span-5 space-y-6">
            <section className="bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] rounded-2xl p-6 space-y-5">
              <h2 className="text-xl font-bold text-[var(--mb-text-primary)] flex items-center gap-2">
                <Mail className="w-5 h-5 text-blue-500" aria-hidden="true" />
                Email Contact
              </h2>

              <div className="space-y-4 text-sm">
                <div className="p-4 rounded-xl bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] space-y-1.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--mb-text-muted)]">
                    General Support &amp; Feedback
                  </p>
                  <p className="text-[var(--mb-text-primary)] break-all">
                    <PlaceholderValue value={siteInfo.supportEmail} asEmail />
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] space-y-1.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--mb-text-muted)]">
                    Privacy &amp; Data Requests
                  </p>
                  <p className="text-[var(--mb-text-primary)] break-all">
                    <PlaceholderValue value={siteInfo.privacyEmail} asEmail />
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] space-y-1.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--mb-text-muted)]">
                    Copyright / DMCA Notices
                  </p>
                  <p className="text-[var(--mb-text-primary)] break-all">
                    <PlaceholderValue value={siteInfo.copyrightEmail} asEmail />
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-[var(--mb-border-subtle)] flex items-start gap-3 text-xs text-[var(--mb-text-secondary)]">
                <Clock className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" aria-hidden="true" />
                <p className="leading-relaxed">
                  Typical response window: <PlaceholderValue value={siteInfo.responseTime} />.
                </p>
              </div>
            </section>

            <section className="bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] rounded-2xl p-6 space-y-3">
              <h2 className="text-base font-bold text-[var(--mb-text-primary)] flex items-center gap-2">
                <Shield className="w-4 h-4 text-indigo-500" aria-hidden="true" />
                Operator &amp; Legal Links
              </h2>
              <p className="text-xs text-[var(--mb-text-secondary)] leading-relaxed">
                Operated by <PlaceholderValue value={siteInfo.operatorName} />. Before submitting
                sensitive account details, review our{' '}
                <Link
                  to="/privacy-policy"
                  className="text-[var(--mb-accent-control)] hover:opacity-80 underline underline-offset-4"
                >
                  Privacy Policy
                </Link>{' '}
                and{' '}
                <Link
                  to="/terms"
                  className="text-[var(--mb-accent-control)] hover:opacity-80 underline underline-offset-4"
                >
                  Terms and Conditions
                </Link>
                .
              </p>
            </section>
          </aside>

          {/* Contact Form */}
          <section
            aria-labelledby="contact-form-heading"
            className="lg:col-span-7 bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] rounded-3xl p-6 sm:p-8 space-y-6"
          >
            <div className="space-y-2">
              <h2
                id="contact-form-heading"
                className="text-2xl font-bold text-[var(--mb-text-primary)] flex items-center gap-2.5"
              >
                <MessageSquare className="w-5 h-5 text-blue-500" aria-hidden="true" />
                Send an Inquiry
              </h2>
              <p className="text-sm text-[var(--mb-text-secondary)]">
                Fields marked with <span className="text-blue-500 font-semibold">*</span> are
                required.
              </p>
            </div>

            {/* Honest Backend Integration Disclosure */}
            <div
              role="note"
              className="p-4 rounded-xl bg-blue-500/10 border border-blue-500/25 flex items-start gap-3 text-xs text-[var(--mb-text-secondary)] leading-relaxed"
            >
              <Info className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold text-[var(--mb-accent-control)] mb-1">
                  Backend Delivery Configuration Notice
                </p>
                <p>
                  This contact form performs full client-side validation. Because the current
                  Movbee backend API does not yet expose a{' '}
                  <code className="font-mono text-[var(--mb-text-primary)] bg-[var(--mb-bg-elevated)] px-1 py-0.5 rounded">
                    POST /api/contact
                  </code>{' '}
                  endpoint, submitting this form validates and prepares your inquiry locally instead
                  of sending an email automatically. Connect a backend endpoint or serverless form
                  handler before going live.
                </p>
              </div>
            </div>

            {/* Centralized polite live region for validation announcements */}
            <div aria-live="polite" className="visually-hidden">
              {liveAnnouncement}
            </div>

            {validatedSubmission ? (
              <div className="space-y-6">
                <div className="p-5 rounded-2xl bg-[var(--mb-status-warning-bg)] border border-[var(--mb-status-warning-border)] space-y-2">
                  <h3 className="text-base font-bold text-[var(--mb-status-warning)]">
                    Inquiry Validated — Backend Integration Required to Send
                  </h3>
                  <p className="text-sm text-[var(--mb-text-secondary)] leading-relaxed">
                    Your input passed all validation checks, and no message was transmitted because
                    a contact delivery endpoint is not yet connected. You can copy your prepared
                    message below{supportConfigured ? ' or email us directly using the address on this page.' : '.'}
                  </p>
                </div>

                <dl className="p-5 rounded-2xl bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] space-y-3 text-sm">
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wider text-[var(--mb-text-muted)]">
                      Name
                    </dt>
                    <dd className="text-[var(--mb-text-primary)] mt-0.5">{validatedSubmission.name}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wider text-[var(--mb-text-muted)]">
                      Email
                    </dt>
                    <dd className="text-[var(--mb-text-primary)] mt-0.5">{validatedSubmission.email}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wider text-[var(--mb-text-muted)]">
                      Subject
                    </dt>
                    <dd className="text-[var(--mb-text-primary)] mt-0.5">{validatedSubmission.subject}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wider text-[var(--mb-text-muted)]">
                      Message
                    </dt>
                    <dd className="text-[var(--mb-text-secondary)] mt-1 whitespace-pre-wrap">
                      {validatedSubmission.message}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={handleCopyPreparedMessage}
                    className="min-h-12 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-white text-sm font-semibold transition-colors"
                  >
                    {copiedPayload ? (
                      <>
                        <Check className="w-4 h-4" aria-hidden="true" />
                        Copied Message Details
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" aria-hidden="true" />
                        Copy Message Details
                      </>
                    )}
                  </button>

                  {supportConfigured && (
                    <a
                      href={`mailto:${siteInfo.supportEmail}?subject=${encodeURIComponent(
                        validatedSubmission.subject
                      )}&body=${encodeURIComponent(
                        `From: ${validatedSubmission.name} (${validatedSubmission.email})\n\n${validatedSubmission.message}`
                      )}`}
                      className="min-h-12 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] hover:border-[var(--mb-border-strong)] text-[var(--mb-text-primary)] text-sm font-semibold transition-colors"
                    >
                      <Mail className="w-4 h-4" aria-hidden="true" />
                      Open in Email Client
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={handleReset}
                    className="min-h-12 inline-flex items-center px-5 py-2.5 rounded-xl bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] hover:border-[var(--mb-border-strong)] text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)] text-sm font-medium transition-colors"
                  >
                    Edit / New Inquiry
                  </button>
                </div>
              </div>
            ) : (
              <form
                aria-labelledby="contact-form-heading"
                onSubmit={handleSubmit}
                noValidate
                className="space-y-6"
              >
                {/* Name */}
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="contact-name" className="text-sm font-semibold text-[var(--mb-text-primary)]">
                    Your Name <span aria-hidden="true" className="text-blue-500">*</span>
                  </label>
                  <span id="contact-name-hint" className="text-xs text-[var(--mb-text-muted)]">
                    Enter your full name or display name (at least 2 characters).
                  </span>
                  <input
                    ref={nameRef}
                    id="contact-name"
                    name="name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    autoComplete="name"
                    enterKeyHint="next"
                    value={values.name}
                    onChange={(e) => handleChange('name', e.target.value)}
                    onBlur={() => handleBlur('name', 'Your Name')}
                    aria-invalid={showFieldError('name') ? 'true' : 'false'}
                    aria-describedby={
                      showFieldError('name')
                        ? 'contact-name-hint contact-name-error'
                        : 'contact-name-hint'
                    }
                    placeholder="Alex Morgan"
                    className={`sync-field w-full min-h-12 px-4 py-3 text-base bg-[var(--mb-bg-elevated)] border rounded-xl text-[var(--mb-text-primary)] placeholder:text-[var(--mb-text-muted)] transition-colors ${
                      showFieldError('name') ? 'border-red-500 user-invalid-fallback' : 'border-[var(--mb-border-subtle)] focus:border-[var(--mb-accent-primary)]'
                    }`}
                  />
                  {showFieldError('name') && (
                    <p
                      id="contact-name-error"
                      className="text-sm text-[var(--mb-status-error)] flex items-center gap-1.5 mt-0.5"
                    >
                      <AlertCircle className="w-4 h-4 text-red-500 shrink-0" aria-hidden="true" />
                      <span>{errors.name}</span>
                    </p>
                  )}
                </div>

                {/* Email */}
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="contact-email" className="text-sm font-semibold text-[var(--mb-text-primary)]">
                    Email Address <span aria-hidden="true" className="text-blue-500">*</span>
                  </label>
                  <span id="contact-email-hint" className="text-xs text-[var(--mb-text-muted)]">
                    Format: you@example.com
                  </span>
                  <input
                    ref={emailRef}
                    id="contact-email"
                    name="email"
                    type="email"
                    required
                    maxLength={150}
                    autoComplete="email"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                    value={values.email}
                    onChange={(e) => handleChange('email', e.target.value)}
                    onBlur={() => handleBlur('email', 'Email Address')}
                    aria-invalid={showFieldError('email') ? 'true' : 'false'}
                    aria-describedby={
                      showFieldError('email')
                        ? 'contact-email-hint contact-email-error'
                        : 'contact-email-hint'
                    }
                    placeholder="you@example.com"
                    className={`sync-field w-full min-h-12 px-4 py-3 text-base bg-[var(--mb-bg-elevated)] border rounded-xl text-[var(--mb-text-primary)] placeholder:text-[var(--mb-text-muted)] transition-colors ${
                      showFieldError('email') ? 'border-red-500 user-invalid-fallback' : 'border-[var(--mb-border-subtle)] focus:border-[var(--mb-accent-primary)]'
                    }`}
                  />
                  {showFieldError('email') && (
                    <p
                      id="contact-email-error"
                      className="text-sm text-[var(--mb-status-error)] flex items-center gap-1.5 mt-0.5"
                    >
                      <AlertCircle className="w-4 h-4 text-red-500 shrink-0" aria-hidden="true" />
                      <span>{errors.email}</span>
                    </p>
                  )}
                </div>

                {/* Subject */}
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="contact-subject" className="text-sm font-semibold text-[var(--mb-text-primary)]">
                    Subject <span aria-hidden="true" className="text-blue-500">*</span>
                  </label>
                  <span id="contact-subject-hint" className="text-xs text-[var(--mb-text-muted)]">
                    Summarize your request (3–150 characters).
                  </span>
                  <input
                    ref={subjectRef}
                    id="contact-subject"
                    name="subject"
                    type="text"
                    required
                    minLength={3}
                    maxLength={150}
                    enterKeyHint="next"
                    value={values.subject}
                    onChange={(e) => handleChange('subject', e.target.value)}
                    onBlur={() => handleBlur('subject', 'Subject')}
                    aria-invalid={showFieldError('subject') ? 'true' : 'false'}
                    aria-describedby={
                      showFieldError('subject')
                        ? 'contact-subject-hint contact-subject-error'
                        : 'contact-subject-hint'
                    }
                    placeholder="Question about watch room synchronization"
                    className={`sync-field w-full min-h-12 px-4 py-3 text-base bg-[var(--mb-bg-elevated)] border rounded-xl text-[var(--mb-text-primary)] placeholder:text-[var(--mb-text-muted)] transition-colors ${
                      showFieldError('subject') ? 'border-red-500 user-invalid-fallback' : 'border-[var(--mb-border-subtle)] focus:border-[var(--mb-accent-primary)]'
                    }`}
                  />
                  {showFieldError('subject') && (
                    <p
                      id="contact-subject-error"
                      className="text-sm text-[var(--mb-status-error)] flex items-center gap-1.5 mt-0.5"
                    >
                      <AlertCircle className="w-4 h-4 text-red-500 shrink-0" aria-hidden="true" />
                      <span>{errors.subject}</span>
                    </p>
                  )}
                </div>

                {/* Message */}
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="contact-message" className="text-sm font-semibold text-[var(--mb-text-primary)]">
                    Message <span aria-hidden="true" className="text-blue-500">*</span>
                  </label>
                  <span id="contact-message-hint" className="text-xs text-[var(--mb-text-muted)]">
                    Provide details about your question or issue (at least 10 characters).
                  </span>
                  <textarea
                    ref={messageRef}
                    id="contact-message"
                    name="message"
                    required
                    minLength={10}
                    maxLength={2000}
                    rows={5}
                    value={values.message}
                    onChange={(e) => handleChange('message', e.target.value)}
                    onBlur={() => handleBlur('message', 'Message')}
                    aria-invalid={showFieldError('message') ? 'true' : 'false'}
                    aria-describedby={
                      showFieldError('message')
                        ? 'contact-message-hint contact-message-error'
                        : 'contact-message-hint'
                    }
                    placeholder="Describe how we can help..."
                    className={`sync-field w-full px-4 py-3 text-base bg-[var(--mb-bg-elevated)] border rounded-xl text-[var(--mb-text-primary)] placeholder:text-[var(--mb-text-muted)] transition-colors resize-y min-h-32 ${
                      showFieldError('message') ? 'border-red-500 user-invalid-fallback' : 'border-[var(--mb-border-subtle)] focus:border-[var(--mb-accent-primary)]'
                    }`}
                  />
                  {showFieldError('message') && (
                    <p
                      id="contact-message-error"
                      className="text-sm text-[var(--mb-status-error)] flex items-center gap-1.5 mt-0.5"
                    >
                      <AlertCircle className="w-4 h-4 text-red-500 shrink-0" aria-hidden="true" />
                      <span>{errors.message}</span>
                    </p>
                  )}
                </div>

                <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <button
                    type="submit"
                    className="min-h-12 inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-white text-sm font-semibold transition-colors shadow-sm"
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
                    Validate &amp; Prepare Message
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="min-h-12 inline-flex items-center justify-center px-4 py-3 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] hover:border-[var(--mb-border-strong)] text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)] text-sm font-medium transition-colors"
                  >
                    Clear Form
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      </div>
    </PublicLayout>
  );
};
