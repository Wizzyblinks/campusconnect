import { useEffect, useState } from "react";
import { BookOpenCheck, LogOut } from "lucide-react";
import { apiRequest } from "./services/api.js";
import {
  formatTermsAcceptanceDate,
  formatTermsLastUpdated,
  getTermsAcceptance,
} from "./services/termsDates.js";

const OFFICIAL_WEBSITE = "https://www.campus-connect.com.ng";
const OFFICIAL_SUPPORT_EMAIL = "campusconnect.customerservice1@gmail.com";
const PRIVACY_CONTACT_EMAIL = "campusconnect.customerservice1@gmail.com";
const REGISTERED_ADDRESS = "Akwa Ibom State, Nigeria.";

const termsSections = [
  {
    heading: "1. INTRODUCTION AND ACCEPTANCE",
    paragraphs: [
      "Welcome to Campus Connect, a digital platform designed to connect students and members of participating educational institutions, provide access to educational resources, facilitate communication, support student communities, and provide other campus-related services.",
      "These Terms and Conditions (\"Terms\") govern your access to and use of Campus Connect, including its website, mobile application, communication features, marketplace, study centre, communities, campus news, entertainment features, and other services provided through the platform.",
      "By creating an account, accessing, or using Campus Connect, you agree to comply with these Terms and all applicable laws of the Federal Republic of Nigeria.",
      "Every user must read and expressly accept these Terms before gaining access to the platform.",
      "If you do not agree to these Terms, you must not use Campus Connect. You may decline acceptance and log out of your account. Access will remain restricted until you accept the applicable Terms.",
    ],
  },
  {
    heading: "2. ELIGIBILITY AND USER REGISTRATION",
    paragraphs: [
      "2.1. Campus Connect is primarily designed for students and members of participating educational institutions.",
      "2.2. Users must provide accurate, complete, and truthful information during registration.",
      "2.3. Users must not register using another person's identity, impersonate another individual, or provide false academic or institutional information.",
      "2.4. Where student verification is required, users must provide the necessary information or documents requested through the platform's verification process.",
      "2.5. Campus Connect reserves the right to restrict, suspend, or reject accounts where registration information is suspected to be false, misleading, fraudulent, or in violation of these Terms.",
      "2.6. Users are responsible for maintaining the confidentiality of their login credentials and for activities carried out through their accounts.",
    ],
  },
  {
    heading: "3. ACCOUNT SECURITY AND RESPONSIBILITY",
    paragraphs: [
      "3.1. Every user is responsible for activities conducted through their account.",
      "3.2. Users must not share their passwords, authentication codes, or other confidential login credentials with unauthorised persons.",
      "3.3. Users must notify Campus Connect if they suspect unauthorised access to their accounts.",
      "3.4. Users must not attempt to bypass authentication, verification, security controls, or platform restrictions.",
      "3.5. Campus Connect may temporarily restrict accounts where suspicious activity, security threats, or violations are detected.",
    ],
  },
  {
    heading: "4. ACCEPTABLE USE OF THE PLATFORM",
    paragraphs: [
      "Users agree to use Campus Connect responsibly and lawfully. The following activities are prohibited:",
      "a. Cyberbullying, harassment, intimidation, threats, or targeted abuse.\nb. Fraud, impersonation, identity theft, phishing, or deceptive activities.\nc. Uploading, sharing, or distributing malicious software, viruses, or harmful digital content.\nd. Unauthorised access to another user's account, personal information, or private communications.\ne. Attempting to interfere with, damage, manipulate, or disrupt Campus Connect's servers, databases, networks, or services.\nf. Sharing false information with the deliberate intention of causing harm, fraud, panic, or reputational damage.\ng. Publishing sexually exploitative content, child sexual abuse material, or other unlawful content.\nh. Sharing another person's private information, photographs, documents, or communications without lawful authority or permission.\ni. Using the platform to promote illegal activities, scams, or fraudulent transactions.\nj. Sending unsolicited bulk messages, spam, or misleading advertisements.\nk. Circumventing moderation systems, account restrictions, or security mechanisms.\nl. Any other conduct prohibited under applicable Nigerian laws.",
    ],
  },
  {
    heading: "5. USER-GENERATED CONTENT",
    paragraphs: [
      "5.1. Users may publish posts, comments, photographs, videos, educational materials, marketplace listings, messages, and other content.",
      "5.2. Users remain responsible for the content they create, upload, transmit, or distribute.",
      "5.3. Users must ensure that they have the necessary rights or permissions to publish content belonging to other individuals or organisations.",
      "5.4. Users must not upload content that infringes copyright, trademarks, privacy rights, or other legal rights.",
      "5.5. By uploading content, users grant Campus Connect a limited, non-exclusive licence to host, store, display, transmit, and process that content solely as reasonably necessary to operate and provide the platform's services.",
      "5.6. This licence does not transfer ownership of users' original content to Campus Connect.",
      "5.7. Campus Connect may remove, restrict, or review content that violates these Terms, applicable laws, or platform safety policies.",
    ],
  },
  {
    heading: "6. MESSAGING AND COMMUNITIES",
    paragraphs: [
      "6.1. Campus Connect provides communication features, including direct messages, group conversations, and student communities.",
      "6.2. Users must communicate respectfully and must not use messaging features to threaten, harass, defraud, intimidate, or exploit other users.",
      "6.3. Users must not distribute unsolicited advertisements, fraudulent links, malware, or unlawful material through private messages or communities.",
      "6.4. Users should exercise caution when communicating with individuals they do not personally know.",
      "6.5. Campus Connect may investigate reported conversations or content where reasonably necessary to address abuse, enforce these Terms, protect users, or comply with legal obligations.",
      "6.6. Users may report inappropriate messages, accounts, or community activities through available reporting mechanisms.",
    ],
  },
  {
    heading: "7. MARKETPLACE AND TRANSACTIONS",
    paragraphs: [
      "7.1. Campus Connect may provide marketplace features that allow users to advertise, buy, or sell permitted products and services.",
      "7.2. Users must provide accurate descriptions, prices, and relevant information about listed products or services.",
      "7.3. Users must not advertise stolen goods, counterfeit products, prohibited items, fraudulent services, or unlawful products.",
      "7.4. Users must not use marketplace features to conduct scams, money laundering, unauthorised financial transactions, or other unlawful activities.",
      "7.5. Where Campus Connect provides payment processing, delivery verification, transaction protection, or dispute resolution, users must comply with the applicable procedures.",
      "7.6. Users acknowledge that Campus Connect may introduce verification procedures, transaction limits, delivery confirmation systems, and dispute resolution mechanisms to protect participants.",
      "7.7. Campus Connect may investigate suspicious transactions, restrict listings, suspend accounts, or withhold a transaction pending investigation where permitted by applicable law and the relevant transaction terms.",
      "7.8. Any applicable transaction charges, delivery fees, refund conditions, and payment procedures must be communicated to users before the relevant transaction is completed.",
    ],
  },
  {
    heading: "8. STUDY CENTRE AND EDUCATIONAL RESOURCES",
    paragraphs: [
      "8.1. Campus Connect may provide educational resources, study materials, documents, notes, and AI-assisted learning tools.",
      "8.2. Users must not upload copyrighted educational materials without appropriate permission or another lawful basis.",
      "8.3. Users must not use educational features to facilitate examination malpractice, plagiarism, academic fraud, or other misconduct.",
      "8.4. AI-generated explanations, summaries, answers, and recommendations are provided for educational assistance.",
      "8.5. AI-generated information may contain errors or inaccuracies and should be independently reviewed before academic or professional use.",
      "8.6. Campus Connect does not guarantee that every educational resource or AI-generated response is complete, accurate, or suitable for a particular academic requirement.",
    ],
  },
  {
    heading: "9. CAMPUS NEWS AND INFORMATION",
    paragraphs: [
      "9.1. Campus Connect may publish campus announcements, institutional updates, student information, and other relevant news.",
      "9.2. Only authorised users may publish official platform announcements or administrative updates.",
      "9.3. Users must not impersonate institutional authorities or publish misleading information presented as an official announcement.",
      "9.4. Campus Connect may remove misleading, fraudulent, or unauthorised announcements.",
      "9.5. Users should independently verify important institutional information with the relevant institution where necessary.",
    ],
  },
  {
    heading: "10. PRIVACY AND PERSONAL DATA PROTECTION",
    paragraphs: [
      "10.1. Campus Connect respects users' privacy and is committed to protecting personal information processed through the platform.",
      "10.2. Personal information may include names, email addresses, telephone numbers, institutional details, profile information, uploaded documents, communications, and other information necessary for platform operations.",
      "10.3. Campus Connect will process personal information in accordance with applicable Nigerian data protection laws, including the Nigeria Data Protection Act 2023.",
      "10.4. Personal information may be processed for purposes including:\na. Account creation and authentication.\nb. Student and institutional verification.\nc. Platform security and fraud prevention.\nd. Communication and notification delivery.\ne. Provision and improvement of platform services.\nf. Customer support and dispute resolution.\ng. Compliance with applicable legal obligations.",
      "10.5. Personal information will not be sold to third parties.",
      "10.6. Personal information may be shared with authorised service providers where necessary to operate the platform, subject to appropriate safeguards and applicable legal requirements.",
      "10.7. Campus Connect will take reasonable technical and organisational measures to protect personal information against unauthorised access, alteration, disclosure, loss, or destruction.",
      "10.8. Users may exercise their applicable data protection rights, including rights relating to access, correction, deletion, objection, and complaints, subject to the conditions provided by law.",
      "10.9. Further information about data collection, processing, retention, and users' privacy rights will be provided in the Campus Connect Privacy Policy.",
    ],
  },
  {
    heading: "11. CYBERSECURITY AND COMPLIANCE WITH NIGERIAN LAW",
    paragraphs: [
      "11.1. All users must comply with applicable laws of the Federal Republic of Nigeria when accessing or using Campus Connect.",
      "11.2. Users must not use Campus Connect to commit or facilitate cybercrime, online fraud, identity theft, unauthorised access, cyberstalking, cyberbullying, phishing, or other unlawful digital activities.",
      "11.3. Campus Connect prohibits activities that violate the Cybercrimes (Prohibition, Prevention, etc.) Act 2015, as amended by the Cybercrimes (Prohibition, Prevention, etc.) Amendment Act 2024.",
      "11.4. Users must not attempt to gain unauthorised access to platform systems, servers, databases, accounts, or electronic communications.",
      "11.5. Campus Connect may preserve relevant records and cooperate with lawful requests from authorised law enforcement agencies in accordance with applicable law and appropriate privacy safeguards.",
      "11.6. Nothing in these Terms prevents a user from exercising rights protected by Nigerian law.",
    ],
  },
  {
    heading: "12. NOTIFICATIONS AND COMMUNICATIONS",
    paragraphs: [
      "12.1. Campus Connect may send users service-related notifications through the application or their registered email addresses.",
      "12.2. Notifications may include security alerts, account updates, verification messages, policy changes, platform announcements, transaction updates, and administrative communications.",
      "12.3. Authorised administrators may issue general announcements to users through the platform's notification system.",
      "12.4. Users are responsible for maintaining an accessible and accurate registered email address.",
      "12.5. Essential service, security, and legal notices may be delivered even where a user has disabled optional promotional notifications.",
    ],
  },
  {
    heading: "13. ACCOUNT SUSPENSION, RESTRICTION AND TERMINATION",
    paragraphs: [
      "13.1. Campus Connect may restrict, suspend, or terminate an account where there are reasonable grounds to believe that the user:",
      "a. Has violated these Terms.\nb. Has engaged in fraudulent or unlawful activities.\nc. Has threatened the security or integrity of the platform.\nd. Has provided false registration or verification information.\ne. Has abused or harassed other users.\nf. Has repeatedly violated platform policies.",
      "13.2. Depending on the circumstances, Campus Connect may issue a warning, temporarily restrict features, request additional verification, suspend access, or terminate an account.",
      "13.3. Where reasonably practicable and legally appropriate, users will be informed of significant account restrictions and available review procedures.",
      "13.4. Users may request account closure through the available account management or support channels.",
      "13.5. Account closure does not automatically require the deletion of information that Campus Connect is legally required or otherwise lawfully entitled to retain.",
    ],
  },
  {
    heading: "14. ACCEPTANCE AND UPDATES TO THESE TERMS",
    paragraphs: [
      "14.1. Every new user must review and expressly accept these Terms before accessing the main Campus Connect platform.",
      "14.2. Acceptance must be provided through an affirmative action, such as selecting an unchecked acceptance box and clicking the \"Accept Terms and Continue\" button.",
      "14.3. Silence, inactivity, or merely opening the Terms and Conditions page will not constitute acceptance.",
      "14.4. Where these Terms are materially updated, Campus Connect may require users to review and accept the revised version before continuing to use the platform.",
      "14.5. A user who declines the Terms or a required updated version will be denied access to the main platform and automatically logged out of the authenticated session.",
      "14.6. Campus Connect may send an email to the user's registered email address explaining that acceptance is required to restore access.",
      "14.7. The email will contain a secure route back to Campus Connect, where the user can review and accept the current Terms.",
      "14.8. A user who does not accept the applicable Terms will remain unable to access the platform's protected features.",
      "14.9. Campus Connect will maintain an electronic record of each user's acceptance, including the relevant Terms version, acceptance date, and time.",
    ],
  },
  {
    heading: "15. PLATFORM AVAILABILITY AND DISCLAIMER",
    paragraphs: [
      "15.1. Campus Connect aims to provide reliable services but does not guarantee uninterrupted or error-free operation.",
      "15.2. Services may occasionally be unavailable due to maintenance, technical failures, security incidents, or circumstances beyond reasonable control.",
      "15.3. Campus Connect does not guarantee the conduct, accuracy of information, or reliability of every individual user.",
      "15.4. Users are responsible for exercising reasonable judgment when interacting with other users or conducting transactions.",
      "15.5. Nothing in these Terms excludes liability where such exclusion is prohibited by applicable law.",
    ],
  },
  {
    heading: "16. INTELLECTUAL PROPERTY",
    paragraphs: [
      "16.1. Campus Connect's platform design, branding, logos, software, original graphics, and proprietary materials remain the property of their respective owners.",
      "16.2. Users must not copy, reproduce, distribute, reverse-engineer, or commercially exploit proprietary platform materials without appropriate authorisation.",
      "16.3. Users retain ownership of their original content, subject to the limited licence described in these Terms.",
    ],
  },
  {
    heading: "17. CHANGES TO THE PLATFORM AND THESE TERMS",
    paragraphs: [
      "17.1. Campus Connect may introduce, modify, suspend, or discontinue platform features as reasonably necessary.",
      "17.2. Campus Connect may update these Terms to reflect legal requirements, security improvements, new features, or changes in platform operations.",
      "17.3. Material changes will be communicated through appropriate platform notifications, email, or an updated Terms and Conditions page.",
      "17.4. Where renewed acceptance is required, users must accept the updated Terms before regaining access to protected platform features.",
    ],
  },
  {
    heading: "18. GOVERNING LAW AND DISPUTE RESOLUTION",
    paragraphs: [
      "18.1. These Terms shall be governed by the laws of the Federal Republic of Nigeria.",
      "18.2. Users are encouraged to contact Campus Connect through its official support channels to resolve complaints or disputes.",
      "18.3. Where a dispute cannot be resolved amicably, it may be referred to a court of competent jurisdiction in Nigeria, subject to applicable law.",
    ],
  },
  {
    heading: "19. CONTACT INFORMATION",
    paragraphs: [
      "For questions, complaints, account-related issues, privacy requests, or concerns regarding these Terms, users may contact Campus Connect through:",
    ],
  },
];

export default function TermsAcceptance({ user, onAccepted, onDecline }) {
  const [accepted, setAccepted] = useState(false);
  const [requiredTermsVersion, setRequiredTermsVersion] = useState(
    user?.requiredTermsVersion || "",
  );
  const [termsLastUpdated, setTermsLastUpdated] = useState("");
  const [loadingVersion, setLoadingVersion] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoadingVersion(true);

    apiRequest("/api/auth/terms-version", { method: "GET" })
      .then((data) => {
        const lastUpdated = formatTermsLastUpdated(data?.lastUpdated);
        if (!data?.requiredTermsVersion || !lastUpdated) {
          throw new Error("The current Terms information is unavailable.");
        }
        if (active) {
          setRequiredTermsVersion(data.requiredTermsVersion);
          setTermsLastUpdated(lastUpdated);
          setError("");
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || "Could not load the current Terms information.");
      })
      .finally(() => {
        if (active) setLoadingVersion(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const currentAcceptance = getTermsAcceptance(
    user?.termsAcceptances,
    requiredTermsVersion,
  );
  const effectiveDate = currentAcceptance
    ? formatTermsAcceptanceDate(currentAcceptance.acceptedAt)
    : "";

  async function handleSubmit(event) {
    event.preventDefault();
    if (!accepted || !requiredTermsVersion || !termsLastUpdated || submitting) return;
    setSubmitting(true);
    setError("");

    try {
      const data = await apiRequest("/api/auth/accept-terms", {
        method: "POST",
        body: JSON.stringify({
          accepted: true,
          version: requiredTermsVersion,
        }),
      });
      onAccepted(data);
    } catch (requestError) {
      setError(requestError.message || "Your acceptance could not be saved.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDecline() {
    if (loggingOut) return;
    setLoggingOut(true);
    setError("");
    try {
      await onDecline();
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 px-4 py-6 text-slate-900 sm:px-6 sm:py-10">
      <div className="mx-auto flex min-h-[calc(100vh-3rem)] w-full max-w-4xl flex-col">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BookOpenCheck className="h-8 w-8 text-blue-700" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold uppercase tracking-[0.16em] text-blue-700">Campus Connect</p>
              <h1 className="text-xl font-extrabold sm:text-2xl">Terms and Conditions</h1>
            </div>
          </div>
          <p className="text-sm text-slate-600">
            Signed in as <span className="font-semibold">{user?.email}</span>
          </p>
        </header>

        <article
          aria-label="Campus Connect Terms and Conditions"
          className="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:max-h-[58vh] sm:p-8"
        >
          <h2 className="text-xl font-extrabold uppercase sm:text-2xl">Terms and Conditions of Use</h2>
          <dl className="my-5 grid gap-3 border-b border-slate-200 pb-5 text-sm sm:grid-cols-2">
            <div><dt className="inline font-semibold">Effective Date: </dt><dd className="inline">{effectiveDate || "Not yet accepted"}</dd></div>
            <div><dt className="inline font-semibold">Last Updated: </dt><dd className="inline">{termsLastUpdated || (loadingVersion ? "Loading..." : "Unavailable")}</dd></div>
            <div><dt className="inline font-semibold">Terms Version: </dt><dd className="inline">{requiredTermsVersion || "Loading..."}</dd></div>
            <div><dt className="inline font-semibold">Platform: </dt><dd className="inline">Campus Connect</dd></div>
            <div>
              <dt className="inline font-semibold">Website/Application: </dt>
              <dd className="inline">
                <a
                  href={OFFICIAL_WEBSITE}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-all text-blue-700 underline decoration-blue-300 underline-offset-2 hover:text-blue-900"
                >
                  {OFFICIAL_WEBSITE}
                </a>
              </dd>
            </div>
          </dl>

          <div className="space-y-6">
            {termsSections.map((section) => (
              <section key={section.heading}>
                <h3 className="mb-2 text-base font-bold text-slate-900">{section.heading}</h3>
                <div className="space-y-2">
                  {section.paragraphs.map((paragraph) => (
                    <p key={paragraph} className="whitespace-pre-line text-sm leading-6 text-slate-700">
                      {paragraph}
                    </p>
                  ))}
                </div>
                {section.heading === "19. CONTACT INFORMATION" && (
                  <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="font-semibold text-slate-900">Official Support Email</dt>
                      <dd className="mt-1">
                        <a
                          href={`mailto:${OFFICIAL_SUPPORT_EMAIL}`}
                          className="break-all text-blue-700 underline decoration-blue-300 underline-offset-2 hover:text-blue-900"
                        >
                          {OFFICIAL_SUPPORT_EMAIL}
                        </a>
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-slate-900">Privacy Contact Email</dt>
                      <dd className="mt-1">
                        <a
                          href={`mailto:${PRIVACY_CONTACT_EMAIL}`}
                          className="break-all text-blue-700 underline decoration-blue-300 underline-offset-2 hover:text-blue-900"
                        >
                          {PRIVACY_CONTACT_EMAIL}
                        </a>
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-slate-900">Registered Address</dt>
                      <dd className="mt-1 text-slate-700">{REGISTERED_ADDRESS}</dd>
                    </div>
                  </dl>
                )}
              </section>
            ))}

            <section>
              <h3 className="mb-2 text-base font-bold text-slate-900">USER ACKNOWLEDGEMENT</h3>
              <p className="text-sm leading-6 text-slate-700">By selecting &quot;Accept Terms and Continue&quot;, I confirm that:</p>
              <ol className="mt-2 list-inside list-decimal space-y-1 text-sm leading-6 text-slate-700">
                <li>I have been given the opportunity to read and understand the Campus Connect Terms and Conditions.</li>
                <li>I agree to comply with the rules and responsibilities contained in these Terms.</li>
                <li>I understand that violations may result in restrictions, suspension, or termination of my account.</li>
                <li>I understand that I must accept applicable updated Terms when acceptance is required to continue using the platform.</li>
              </ol>
              <p className="mt-3 text-sm font-semibold text-slate-800">Acceptance is voluntary and must be expressly indicated.</p>
              <p className="mt-3 text-sm font-bold text-blue-700">CAMPUS CONNECT – Connecting Students. Building Communities.</p>
            </section>
          </div>
        </article>

        <form onSubmit={handleSubmit} className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <label className="flex cursor-pointer items-start gap-3 text-sm leading-6 text-slate-800">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(event) => setAccepted(event.target.checked)}
              className="mt-1 h-4 w-4 shrink-0 accent-blue-700"
            />
            <span>I have read and understood the Terms and Conditions, and I expressly agree to them.</span>
          </label>

          {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}

          <div className="mt-4 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={handleDecline}
              disabled={loggingOut}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              {loggingOut ? "Logging out..." : "Decline and log out"}
            </button>
            <button
              type="submit"
              disabled={!accepted || submitting || loadingVersion || !requiredTermsVersion || !termsLastUpdated}
              className="min-h-11 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? "Saving acceptance..." : "Accept Terms and Continue"}
            </button>
          </div>
          <p role="status" aria-live="polite" className="sr-only">
            {loadingVersion ? "Loading the current Terms version." : submitting ? "Saving Terms acceptance." : ""}
          </p>
        </form>
      </div>
    </main>
  );
}
