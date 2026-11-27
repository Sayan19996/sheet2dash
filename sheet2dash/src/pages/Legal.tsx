import { SITE } from '../config';

type Page = 'terms' | 'privacy' | 'refund' | 'contact';

const TITLES: Record<Page, string> = { terms: 'Terms of Service', privacy: 'Privacy Policy', refund: 'Cancellation & Refund Policy', contact: 'Contact Us' };

/**
 * Starter policy text. Review it (ideally with a lawyer) and edit src/config.ts before going live.
 * Razorpay asks for these four pages during account activation.
 */
export function LegalPage({ page }: { page: Page }) {
  const s = SITE;
  const body: Record<Page, React.ReactNode> = {
    terms: (
      <>
        <p>These terms govern your use of {s.name} (the “Service”), operated by {s.businessName}. By using the Service or making a payment you agree to them.</p>
        <h2>The Service</h2>
        <p>{s.name} lets you upload a spreadsheet, preview dashboards built from it in your browser for free, and pay to download those dashboards as HTML, Excel and PDF files. Prices are shown in Indian Rupees before payment.</p>
        <h2>Your data</h2>
        <p>Spreadsheet files and rows are processed inside your browser and are not uploaded to our servers. If you choose to use the AI assistant, your prompt and limited dashboard metadata are sent to Google Gemini after you consent. You are responsible for having the right to use the data you process and any information you enter into the assistant.</p>
        <h2>Payments</h2>
        <p>Payments are processed by Razorpay. Each payment unlocks the download of one dashboard type for the data and settings on screen at the time of payment. Download links are valid for a limited time; you can restore them for 7 days using your payment ID.</p>
        <h2>Acceptable use</h2>
        <p>Do not attempt to bypass payment, reverse-engineer the paid files for resale, or use the Service for unlawful purposes.</p>
        <h2>Disclaimer</h2>
        <p>Dashboards are generated automatically from your data. Check important figures against your source before relying on them. The Service is provided “as is” and our total liability is limited to the amount you paid for the download in question.</p>
        <h2>Governing law</h2>
        <p>These terms are governed by the laws of {s.jurisdiction}.</p>
      </>
    ),
    privacy: (
      <>
        <p>{s.businessName} respects your privacy. This policy explains what we collect when you use {s.name}.</p>
        <h2>Spreadsheet data</h2>
        <p>Your spreadsheet file and rows are read and processed entirely in your browser and are not uploaded to our servers. If you opt into the AI assistant, your chat prompts, spreadsheet column names and data types, and current dashboard settings are sent through our Cloudflare Function to Google Gemini so it can suggest dashboard changes. Spreadsheet rows and unique cell values are not included automatically, but any information you type into a prompt is sent. The assistant does not store chat history on our servers.</p>
        <p>The assistant uses Google's Gemini API free tier, whose terms may allow submitted prompts to be used to improve Google products. Do not send sensitive information through the assistant. Google's privacy terms apply to information sent to Gemini.</p>
        <h2>Payment data</h2>
        <p>When you pay, Razorpay collects your payment details and contact information under its own privacy policy. We receive the order ID, payment ID, amount, status, and the email or phone number you gave Razorpay, which we keep to provide support and meet legal obligations.</p>
        <h2>Technical data</h2>
        <p>Our hosting provider (Cloudflare) may log IP addresses and request metadata for security and reliability. We do not use advertising trackers.</p>
        <h2>Contact</h2>
        <p>For any privacy request write to {s.supportEmail}.</p>
      </>
    ),
    refund: (
      <>
        <p>Because each purchase is a digital download delivered immediately, payments are generally non-refundable once the files have been downloaded.</p>
        <h2>When we will refund</h2>
        <ul>
          <li>You were charged but could not download the files and we cannot restore the download within 48 hours.</li>
          <li>You were charged more than once for the same download.</li>
          <li>The downloaded file is corrupted or will not open and we cannot fix it.</li>
        </ul>
        <h2>How to ask</h2>
        <p>Email {s.supportEmail} within 7 days of payment with your Razorpay payment ID. Approved refunds are issued to the original payment method within 5–7 working days.</p>
        <h2>Cancellation</h2>
        <p>There are no subscriptions. Nothing renews automatically, so there is nothing to cancel.</p>
      </>
    ),
    contact: (
      <>
        <p>We usually reply within one working day.</p>
        <ul>
          <li>Email: {s.supportEmail}</li>
          <li>Phone: {s.phone}</li>
          <li>Address: {s.address}</li>
          <li>Business: {s.businessName}</li>
        </ul>
        <p>For payment issues, include your Razorpay payment ID (starts with “pay_”).</p>
      </>
    ),
  };
  return (
    <div className="min-h-screen bg-[#f6f7f9]">
      <div className="mx-auto max-w-3xl px-5 py-10">
        <a href="#" className="text-sm text-brand-600 hover:underline">
          ← {s.name}
        </a>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-ink">{TITLES[page]}</h1>
        <p className="mt-1 text-sm text-ink2">Last updated {s.lastUpdated}</p>
        <article className="legal mt-6 space-y-3 text-[15px] leading-relaxed text-ink [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc">{body[page]}</article>
      </div>
    </div>
  );
}
