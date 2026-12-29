/**
 * Curated CompTIA Security+ (SY0-701) study bank for Memento.
 * Every question carries a reference so the coach never answers from thin air.
 */

export type DomainId = "general" | "threats" | "architecture" | "operations" | "program";

export interface Domain {
  id: DomainId;
  name: string;
  short: string;
  weight: number;
  blurb: string;
}

export const DOMAINS: Domain[] = [
  { id: "general", name: "General Security Concepts", short: "General concepts", weight: 12, blurb: "CIA triad, AAA, zero trust, cryptography, PKI." },
  { id: "threats", name: "Threats, Vulnerabilities & Mitigations", short: "Threats & vulns", weight: 22, blurb: "Malware, social engineering, vulnerabilities, hardening." },
  { id: "architecture", name: "Security Architecture", short: "Architecture", weight: 18, blurb: "Networks, cloud, IAM, segmentation, deception." },
  { id: "operations", name: "Security Operations", short: "Operations", weight: 28, blurb: "Monitoring, incident response, patching, backups." },
  { id: "program", name: "Security Program & Oversight", short: "Program & risk", weight: 20, blurb: "Risk, governance, compliance, awareness." },
];

export const DOMAIN_BY_ID: Record<DomainId, Domain> = Object.fromEntries(
  DOMAINS.map((d) => [d.id, d]),
) as Record<DomainId, Domain>;

export interface Question {
  id: string;
  domain: DomainId;
  topic: string;
  question: string;
  options: string[];
  answer: number;
  explanation: string;
  reference: string;
}

const REF = (n: number, name: string) => `CompTIA Security+ SY0-701 · Domain ${n}: ${name}`;

export const QUESTIONS: Question[] = [
  // ── Domain 1: General Security Concepts (12%) ────────────────────────────
  {
    id: "g1", domain: "general", topic: "cryptography",
    question: "Which property of a cryptographic hash function makes it useful for detecting a tampered file?",
    options: [
      "It keeps the file confidential",
      "It produces a fixed-length digest that changes if the input changes",
      "It encrypts the file with a shared key",
      "It proves the file came from a trusted website",
    ],
    answer: 1,
    explanation: "A hash function turns any input into a fixed-length digest. The same input always gives the same digest, and any change gives a different one — so comparing digests reveals tampering. Hashing does not provide confidentiality.",
    reference: REF(1, "General Security Concepts"),
  },
  {
    id: "g2", domain: "general", topic: "cryptography",
    question: "Symmetric encryption uses which of the following to encrypt and decrypt data?",
    options: [
      "A public key to encrypt and a private key to decrypt",
      "The same shared secret key for both operations",
      "A one-way hash of the message",
      "A digital certificate issued by a CA",
    ],
    answer: 1,
    explanation: "Symmetric encryption uses one shared secret key for both encryption and decryption, so the key must be distributed securely. Public/private key pairs belong to asymmetric encryption.",
    reference: REF(1, "General Security Concepts"),
  },
  {
    id: "g3", domain: "general", topic: "pki",
    question: "What does a digital certificate mainly bind together?",
    options: [
      "A username and a password",
      "A public key and an identity, signed by a certificate authority",
      "A session key and an IP address",
      "A hash and a ciphertext",
    ],
    answer: 1,
    explanation: "A certificate authority signs a certificate that binds a public key to an identity (a person, device, or service). That is what lets you trust that a public key really belongs to who it claims.",
    reference: REF(1, "General Security Concepts"),
  },
  {
    id: "g4", domain: "general", topic: "zero-trust",
    question: "Which statement best describes a zero-trust approach?",
    options: [
      "Trust devices once they join the internal network",
      "Never trust by default — verify every request continuously",
      "Rely only on a strong perimeter firewall",
      "Require passwords but no MFA for internal users",
    ],
    answer: 1,
    explanation: "Zero trust means no implicit trust based on network location. Every request is authenticated, authorised and continuously evaluated, with least privilege and micro-segmentation.",
    reference: REF(1, "General Security Concepts"),
  },
  {
    id: "g5", domain: "general", topic: "cryptography",
    question: "Which mechanism provides non-repudiation for a message?",
    options: [
      "Symmetric encryption",
      "A digital signature created with the sender's private key",
      "Compression",
      "A hash stored on the sender's laptop",
    ],
    answer: 1,
    explanation: "A digital signature is created with the sender's private key and verified with their public key. Only the sender holds that private key, so they cannot credibly deny signing the message.",
    reference: REF(1, "General Security Concepts"),
  },

  // ── Domain 2: Threats, Vulnerabilities & Mitigations (22%) ───────────────
  {
    id: "t1", domain: "threats", topic: "phishing",
    question: "A user receives an email impersonating the IT helpdesk asking them to click a link and sign in. Which attack is this?",
    options: ["Phishing", "Rootkit", "Buffer overflow", "DNS poisoning"],
    answer: 0,
    explanation: "Phishing tricks a user into clicking a link or opening an attachment and handing over credentials or data. Reporting suspicious mail and verifying the sender are key defences.",
    reference: REF(2, "Threats, Vulnerabilities & Mitigations"),
  },
  {
    id: "t2", domain: "threats", topic: "malware",
    question: "Which type of malware encrypts files and demands payment to restore access?",
    options: ["Keylogger", "Ransomware", "Adware", "Spyware"],
    answer: 1,
    explanation: "Ransomware encrypts or steals data and demands payment. Offline, immutable backups and tested recovery plans are the strongest defence — paying does not guarantee recovery.",
    reference: REF(2, "Threats, Vulnerabilities & Mitigations"),
  },
  {
    id: "t3", domain: "threats", topic: "sql-injection",
    question: "Which remediation best prevents SQL injection in a web application?",
    options: [
      "Use parameterized queries and input validation",
      "Disable TLS on the login page",
      "Store passwords with MD5",
      "Put the database on the DMZ",
    ],
    answer: 0,
    explanation: "Parameterized (prepared) statements keep user input out of the SQL command itself, and input validation adds a second layer. Never build queries by concatenating user input.",
    reference: REF(2, "Threats, Vulnerabilities & Mitigations"),
  },
  {
    id: "t4", domain: "threats", topic: "xss",
    question: "An attacker injects a script into a trusted website so that it runs in other users' browsers. This is:",
    options: ["Cross-site scripting (XSS)", "SQL injection", "Cross-site request forgery (CSRF)", "Privilege escalation"],
    answer: 0,
    explanation: "XSS injects client-side script into a trusted page, which then runs in a victim's browser (and can steal session cookies). Output encoding and a strong Content Security Policy reduce the risk.",
    reference: REF(2, "Threats, Vulnerabilities & Mitigations"),
  },
  {
    id: "t5", domain: "threats", topic: "vulnerabilities",
    question: "What is a zero-day vulnerability?",
    options: [
      "A flaw the attacker has known about for more than a year",
      "A flaw unknown to the vendor with no official patch yet",
      "A misconfigured firewall rule",
      "A weak password policy",
    ],
    answer: 1,
    explanation: "A zero-day is a vulnerability the vendor does not yet know about (or has not patched), so defenders have zero days of advance warning. Compensating controls and rapid detection matter.",
    reference: REF(2, "Threats, Vulnerabilities & Mitigations"),
  },
  {
    id: "t6", domain: "threats", topic: "least-privilege",
    question: "Why is least privilege an effective mitigation?",
    options: [
      "It removes the need for logging",
      "It limits what a compromised account can do",
      "It makes passwords easier to remember",
      "It eliminates the need for patching",
    ],
    answer: 1,
    explanation: "Least privilege gives users and services only the access they need. If an account is compromised, the attacker inherits only those limited rights, shrinking the blast radius.",
    reference: REF(2, "Threats, Vulnerabilities & Mitigations"),
  },

  // ── Domain 3: Security Architecture (18%) ────────────────────────────────
  {
    id: "a1", domain: "architecture", topic: "segmentation",
    question: "What is the main security benefit of network segmentation?",
    options: [
      "It makes the network faster",
      "It limits how far an attacker can move after compromise",
      "It replaces the need for authentication",
      "It encrypts all data automatically",
    ],
    answer: 1,
    explanation: "Segmentation splits the network into zones with enforced controls between them. An attacker who lands in one zone cannot freely reach the rest — lateral movement is contained.",
    reference: REF(3, "Security Architecture"),
  },
  {
    id: "a2", domain: "architecture", topic: "dmz",
    question: "Why is a DMZ (screened subnet) used?",
    options: [
      "To host internet-facing services away from the internal network",
      "To store offline backups",
      "To replace endpoint detection",
      "To speed up DNS lookups",
    ],
    answer: 0,
    explanation: "A DMZ places systems that must face the internet in a separate segment, so if one is compromised the internal network is still protected by the inner firewall.",
    reference: REF(3, "Security Architecture"),
  },
  {
    id: "a3", domain: "architecture", topic: "mfa",
    question: "A smart card plus a PIN is which combination of authentication factors?",
    options: [
      "Something you know + something you are",
      "Something you have + something you know",
      "Something you are + somewhere you are",
      "Something you have + something you are",
    ],
    answer: 1,
    explanation: "The smart card is something you have; the PIN is something you know. Together they are multi-factor authentication because they use two different factor categories.",
    reference: REF(3, "Security Architecture"),
  },
  {
    id: "a4", domain: "architecture", topic: "cloud",
    question: "Under the shared responsibility model for IaaS, who is responsible for patching the guest operating system?",
    options: [
      "The cloud provider",
      "The customer",
      "The internet service provider",
      "Nobody — the hypervisor handles it",
    ],
    answer: 1,
    explanation: "In IaaS the provider secures the cloud itself (physical facilities, hardware, hypervisor). The customer secures what runs in the cloud: guest OS patching, applications, identities and data.",
    reference: REF(3, "Security Architecture"),
  },
  {
    id: "a5", domain: "architecture", topic: "network",
    question: "Which technology terminates TLS and distributes incoming requests across several web servers?",
    options: ["A reverse proxy / load balancer", "A honeypot", "A DHCP server", "A tape library"],
    answer: 0,
    explanation: "A reverse proxy or load balancer sits in front of the servers, can terminate TLS, and spreads traffic across a pool to improve availability and hide internal topology.",
    reference: REF(3, "Security Architecture"),
  },
  {
    id: "a6", domain: "architecture", topic: "honeypot",
    question: "What is the primary purpose of a honeypot?",
    options: [
      "To back up critical files",
      "To lure attackers and observe their tactics",
      "To block all outbound traffic",
      "To replace the firewall",
    ],
    answer: 1,
    explanation: "A honeypot is a deliberately exposed decoy system. It distracts attackers, wastes their time, and generates high-signal alerts about their tools and techniques.",
    reference: REF(3, "Security Architecture"),
  },

  // ── Domain 4: Security Operations (28%) ──────────────────────────────────
  {
    id: "o1", domain: "operations", topic: "incident-response",
    question: "During a suspected ransomware outbreak, isolating affected hosts belongs to which incident response phase?",
    options: ["Preparation", "Containment", "Post-incident activity", "Lessons learned"],
    answer: 1,
    explanation: "Containment stops the incident from spreading — for ransomware, that means isolating or disconnecting affected hosts. Eradication and recovery follow once the spread is stopped.",
    reference: REF(4, "Security Operations"),
  },
  {
    id: "o2", domain: "operations", topic: "siem",
    question: "What is the main purpose of a SIEM?",
    options: [
      "Store backups",
      "Collect and correlate logs from many sources to detect incidents",
      "Encrypt disk volumes",
      "Replace antivirus software",
    ],
    answer: 1,
    explanation: "A SIEM centralises logs and events from endpoints, network devices, servers and applications, correlates them, and raises alerts so analysts can spot incidents faster.",
    reference: REF(4, "Security Operations"),
  },
  {
    id: "o3", domain: "operations", topic: "dlp",
    question: "Which tool is designed primarily to prevent sensitive data from leaving the organisation?",
    options: ["DLP", "NAC", "DHCP", "RAID"],
    answer: 0,
    explanation: "Data loss prevention (DLP) inspects content moving through email, web, removable media and endpoints, and blocks or alerts when sensitive data crosses a policy boundary.",
    reference: REF(4, "Security Operations"),
  },
  {
    id: "o4", domain: "operations", topic: "nac",
    question: "Which technology checks an endpoint's health (patches, antivirus, disk encryption) before letting it onto the network?",
    options: ["Network access control (NAC)", "A load balancer", "A honeypot", "A ticket queue"],
    answer: 0,
    explanation: "NAC evaluates a device's posture before granting network access, and can quarantine non-compliant endpoints until they are patched or remediated.",
    reference: REF(4, "Security Operations"),
  },
  {
    id: "o5", domain: "operations", topic: "backup",
    question: "A backup strategy keeps three copies of data on two media types, with one copy off-site. Which risk does this mainly protect against?",
    options: [
      "Weak password policy",
      "Site-wide loss such as fire, theft, or ransomware",
      "Phishing emails",
      "SQL injection",
    ],
    answer: 1,
    explanation: "The 3-2-1 rule protects against losing everything in one place: local hardware failure, fire or theft, or ransomware encrypting online copies. An off-site copy can be isolated from the attack.",
    reference: REF(4, "Security Operations"),
  },
  {
    id: "o6", domain: "operations", topic: "vulnerability-management",
    question: "A vulnerability scan finds missing patches on 40 servers. What is the best next step?",
    options: [
      "Ignore them because a scan is not proof",
      "Prioritise and remediate the highest-risk findings according to policy",
      "Disable logging on the servers",
      "Publish the scan results publicly",
    ],
    answer: 1,
    explanation: "Vulnerability management is a cycle: identify, prioritise by risk (severity, exposure, asset criticality), remediate or mitigate, then verify. Fixing the highest-risk items first reduces real risk fastest.",
    reference: REF(4, "Security Operations"),
  },

  // ── Domain 5: Security Program Management & Oversight (20%) ──────────────
  {
    id: "p1", domain: "program", topic: "risk-management",
    question: "A company buys cyber insurance to handle the financial impact of a breach. Which risk response is this?",
    options: ["Avoidance", "Transference", "Mitigation", "Acceptance"],
    answer: 1,
    explanation: "Risk transference shifts the financial impact to a third party — typically insurance or contractual agreements. Mitigation reduces likelihood or impact; avoidance stops the risky activity.",
    reference: REF(5, "Security Program Management & Oversight"),
  },
  {
    id: "p2", domain: "program", topic: "bcp-drp",
    question: "Which plan focuses specifically on restoring critical IT systems and data after a disaster?",
    options: [
      "Business continuity plan (BCP)",
      "Disaster recovery plan (DRP)",
      "Acceptable use policy",
      "Incident response plan",
    ],
    answer: 1,
    explanation: "The DRP is the technical plan for restoring IT systems and data after a disruption. The BCP is broader: it keeps essential business operations running during the disruption.",
    reference: REF(5, "Security Program Management & Oversight"),
  },
  {
    id: "p3", domain: "program", topic: "third-party",
    question: "Which control best manages third-party vendor risk?",
    options: [
      "Give every vendor admin access",
      "Require security requirements in contracts, including right-to-audit clauses",
      "Ignore vendors once the contract is signed",
      "Store vendor passwords in shared spreadsheets",
    ],
    answer: 1,
    explanation: "Vendor risk is managed before and during the relationship: due diligence, contractual security requirements, right-to-audit clauses, and periodic reassessment.",
    reference: REF(5, "Security Program Management & Oversight"),
  },
  {
    id: "p4", domain: "program", topic: "compliance",
    question: "A US hospital must protect patient health records. Which regulation applies?",
    options: ["PCI DSS", "HIPAA", "GDPR", "SOX"],
    answer: 1,
    explanation: "HIPAA governs the privacy and security of protected health information in the US. PCI DSS covers cardholder data, GDPR covers personal data of people in the EU, and SOX covers financial reporting controls.",
    reference: REF(5, "Security Program Management & Oversight"),
  },
  {
    id: "p5", domain: "program", topic: "awareness",
    question: "Why do organisations run phishing simulations and security awareness training?",
    options: [
      "To replace technical controls like MFA",
      "To reduce the likelihood that staff fall for social engineering",
      "To increase email storage",
      "To avoid logging requirements",
    ],
    answer: 1,
    explanation: "Awareness training and realistic simulations build recognition of social engineering. They complement technical controls — they do not replace MFA or email filtering.",
    reference: REF(5, "Security Program Management & Oversight"),
  },
  {
    id: "p6", domain: "program", topic: "data-classification",
    question: "What is the purpose of data classification?",
    options: [
      "To compress files",
      "To label data by sensitivity so the right handling controls apply",
      "To replace encryption",
      "To increase network bandwidth",
    ],
    answer: 1,
    explanation: "Classification (for example public, private, confidential, restricted) tells everyone how data must be handled: who may access it, how it is stored, shared, retained and disposed of.",
    reference: REF(5, "Security Program Management & Oversight"),
  },
];

// ── Area resolution: natural phrases → domain / topic ──────────────────────
const AREA_RULES: { re: RegExp; domain: DomainId; topic?: string; label: string }[] = [
  { re: /crypto|encrypt|hash|symmetric|asymmetric|\bpki\b|certificate|digital signature|non.?repudiat/i, domain: "general", topic: "cryptography", label: "Cryptography" },
  { re: /zero.?trust/i, domain: "general", topic: "zero-trust", label: "Zero trust" },
  { re: /general security|security concepts|\bcia\b|\baaa\b/i, domain: "general", label: "General security concepts" },
  { re: /phish|social engineer/i, domain: "threats", topic: "phishing", label: "Phishing & social engineering" },
  { re: /ransom|malware|keylogger|spyware|adware/i, domain: "threats", topic: "malware", label: "Malware & ransomware" },
  { re: /sql ?inject|injection/i, domain: "threats", topic: "sql-injection", label: "SQL injection" },
  { re: /\bxss\b|cross.?site scripting/i, domain: "threats", topic: "xss", label: "Cross-site scripting" },
  { re: /zero.?day|vulnerab/i, domain: "threats", topic: "vulnerabilities", label: "Vulnerabilities" },
  { re: /least privilege/i, domain: "threats", topic: "least-privilege", label: "Least privilege" },
  { re: /threat|attack/i, domain: "threats", label: "Threats & vulnerabilities" },
  { re: /segment/i, domain: "architecture", topic: "segmentation", label: "Network segmentation" },
  { re: /\bdmz\b|screened subnet/i, domain: "architecture", topic: "dmz", label: "DMZ" },
  { re: /\bmfa\b|multi.?factor|smart card/i, domain: "architecture", topic: "mfa", label: "Multi-factor authentication" },
  { re: /cloud|iaas|shared responsibility/i, domain: "architecture", topic: "cloud", label: "Cloud security" },
  { re: /honeypot|deception/i, domain: "architecture", topic: "honeypot", label: "Deception & honeypots" },
  { re: /\biam\b|identity|access management|reverse proxy|load balancer|firewall/i, domain: "architecture", topic: "network", label: "Security architecture" },
  { re: /incident response|\bir\b|containment/i, domain: "operations", topic: "incident-response", label: "Incident response" },
  { re: /\bsiem\b|log|monitor/i, domain: "operations", topic: "siem", label: "SIEM & monitoring" },
  { re: /\bdlp\b|data loss/i, domain: "operations", topic: "dlp", label: "Data loss prevention" },
  { re: /\bnac\b|network access control/i, domain: "operations", topic: "nac", label: "Network access control" },
  { re: /backup|3-2-1|3, ?2, ?1/i, domain: "operations", topic: "backup", label: "Backups" },
  { re: /patch|vulnerability management|hardening/i, domain: "operations", topic: "vulnerability-management", label: "Vulnerability management" },
  { re: /operations|security operations|\bsoc\b/i, domain: "operations", label: "Security operations" },
  { re: /network/i, domain: "architecture", label: "Network security" },
  { re: /insurance|risk (transfer|management)|transfer/i, domain: "program", topic: "risk-management", label: "Risk management" },
  { re: /\bbcp\b|\bdrp\b|disaster|continuity/i, domain: "program", topic: "bcp-drp", label: "BCP & disaster recovery" },
  { re: /vendor|third.?party|supplier/i, domain: "program", topic: "third-party", label: "Third-party risk" },
  { re: /compliance|\bhipaa\b|\bgdpr\b|\bpci\b|\bsox\b|\baudit\b|policy|governance/i, domain: "program", topic: "compliance", label: "Compliance & governance" },
  { re: /awareness|training|phishing simulation/i, domain: "program", topic: "awareness", label: "Security awareness" },
  { re: /classification/i, domain: "program", topic: "data-classification", label: "Data classification" },
  { re: /program|oversight/i, domain: "program", label: "Security program & oversight" },
];

export interface ResolvedArea {
  domain: DomainId;
  topic?: string;
  label: string;
}

export function resolveArea(text: string): ResolvedArea | null {
  const cleaned = text.trim();
  if (!cleaned) return null;
  for (const rule of AREA_RULES) {
    if (rule.re.test(cleaned)) return { domain: rule.domain, topic: rule.topic, label: rule.label };
  }
  return null;
}

export function questionById(id: string): Question | undefined {
  return QUESTIONS.find((q) => q.id === id);
}

export function domainName(id: DomainId): string {
  return DOMAIN_BY_ID[id]?.name ?? id;
}
