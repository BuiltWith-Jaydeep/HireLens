// `bun run db:seed:files` — gives every demo resume row a real PDF in the
// bucket, so a recruiter can open a demo applicant's resume (owner decision
// 2026-10-03; the demo seed itself only writes rows). Dev only.
//
// Each demo candidate gets ONE background — taken from the first job they
// applied to (a store applicant has a retail resume, a QA applicant a testing
// one) — so the resumes differ the way real ones do. Search by meaning (B13b)
// needs that: forty copies of the same page give it nothing to tell apart
// (owner decision 2026-10-04).
//
// Add-only like the other seeds: an object that already exists is left alone,
// so a resume uploaded by hand is never overwritten.
// `bun run db:seed:files --refresh` writes the generated files again (only the
// demo seed's own keys — a file uploaded through the app has another key).
// After a refresh run `bun run ai:embed` so search reads the new text.
// Unlike the other seed scripts this one needs the storage settings, so it
// reads src/config.ts (the whole server/.env must be valid).
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { mockApplications, mockJobs, mockProfiles, mockUsers } from "@shared/demo/mockData.js";
import { config } from "../../src/config.js";
import { createS3Storage } from "../../src/lib/storage.js";
import { nodeEnvOf, seedPrisma } from "./env.js";
import { assertNotProduction } from "./guard.js";

interface Role {
  company: string;
  title: string;
  years: string;
  points: string[];
}
interface Background {
  headline: string;
  summary: string[];
  skills: string[];
  roles: Role[];
  education: string;
  projects: string[];
}

/** Two or three people per field, so the applicants of one job differ too. */
const BACKGROUNDS: Record<string, Background[]> = {
  frontend: [
    {
      headline: "Frontend Developer",
      summary: ["Frontend developer with 3 years of experience building React and TypeScript web applications.", "Comfortable owning a feature from the design hand-off to the production release."],
      skills: ["React", "TypeScript", "Redux", "Tailwind CSS", "TanStack Query", "Vitest", "Accessibility", "Figma"],
      roles: [
        { company: "Pixelcraft Studio, Ahmedabad", title: "Frontend Developer", years: "2023 - Present", points: ["Built a recruiter dashboard in React and TypeScript used by 4,000 people a day.", "Cut the first page load from 4.1 s to 1.6 s with code splitting and image compression.", "Wrote component tests with Vitest and Testing Library; coverage went from 20% to 78%."] },
        { company: "Brightweb Solutions, Surat", title: "Junior Web Developer", years: "2021 - 2023", points: ["Turned Figma designs into responsive pages for 12 client websites.", "Fixed keyboard and screen-reader problems found in an accessibility audit."] },
      ],
      education: "B.E. Computer Engineering - Gujarat Technological University, 2017 - 2021",
      projects: ["Open-source date picker component (1,200 downloads a month).", "Personal blog built with Astro and MDX."],
    },
    {
      headline: "UI Developer",
      summary: ["UI developer with 4 years in e-commerce, most of it on shopping carts and checkout pages.", "Works closely with backend engineers on payment flows."],
      skills: ["Vue.js", "JavaScript", "Nuxt", "SCSS", "REST APIs", "Jest", "Web performance"],
      roles: [
        { company: "ShopNest Retail Tech, Pune", title: "UI Developer", years: "2022 - Present", points: ["Built the checkout flow with Razorpay and UPI; handled failed payments and refunds on screen.", "Reduced cart abandonment by 9% by simplifying the address and payment steps.", "Added saved cards and one-tap pay for returning customers."] },
        { company: "Kartly, Mumbai", title: "Web Developer", years: "2020 - 2022", points: ["Maintained the product listing and search pages for 40,000 products.", "Set up Jest tests for the cart's price and discount rules."] },
      ],
      education: "B.Sc. Information Technology - Mumbai University, 2017 - 2020",
      projects: ["A price-drop alert browser extension.", "Invoice generator for small shops."],
    },
    {
      headline: "Computer Science Student",
      summary: ["Final-year student looking for a first role in web development.", "Learns quickly and enjoys building small tools that people actually use."],
      skills: ["HTML", "CSS", "JavaScript", "React basics", "Git", "C++", "Public speaking"],
      roles: [
        { company: "CodeClub, LD College of Engineering", title: "Coding Club Lead", years: "2024 - Present", points: ["Led a student club of 40 members and ran weekly problem-solving sessions.", "Organised a 24-hour hackathon with 18 teams and three sponsors."] },
        { company: "Freelance", title: "Website Builder", years: "2023 - 2024", points: ["Built landing pages for a local bakery and a tuition centre.", "Kept both sites updated and answered the owners' questions."] },
      ],
      education: "B.Tech Computer Science - LD College of Engineering, 2022 - 2026 (CGPA 8.4)",
      projects: ["College timetable app used by 300 classmates.", "Tic-tac-toe with an unbeatable computer player."],
    },
  ],
  backend: [
    {
      headline: "Backend Engineer",
      summary: ["Backend engineer with 6 years of experience designing APIs and data pipelines for fintech products.", "Has led a team and been on call for money-moving systems."],
      skills: ["Node.js", "TypeScript", "PostgreSQL", "Redis", "Kafka", "Docker", "AWS", "System design"],
      roles: [
        { company: "PayStream Technologies, Pune", title: "Senior Backend Engineer", years: "2022 - Present", points: ["Designed the payments ledger API; it settles 2 lakh transactions a day without a mismatch.", "Led a team of 4 engineers and ran the weekly design review.", "Built the nightly reconciliation job with the bank's settlement files."] },
        { company: "Routewise Logistics, Bengaluru", title: "Backend Engineer", years: "2019 - 2022", points: ["Wrote the order-tracking service in Node.js and PostgreSQL.", "Cut the p95 response time from 900 ms to 180 ms with caching in Redis."] },
      ],
      education: "B.Tech Information Technology - NIT Surat, 2015 - 2019",
      projects: ["A rate limiter library for Express.", "Talk: 'Idempotency keys in payment APIs' at a local meetup."],
    },
    {
      headline: "Java Developer",
      summary: ["Java developer with 4 years of experience on warehouse and delivery software.", "Prefers boring, well-tested code."],
      skills: ["Java", "Spring Boot", "MySQL", "RabbitMQ", "JUnit", "Jenkins", "Microservices"],
      roles: [
        { company: "CargoLink Systems, Chennai", title: "Software Engineer", years: "2021 - Present", points: ["Built the warehouse stock service in Spring Boot for 30 warehouses.", "Moved a monolith's billing module into its own service with no downtime.", "Wrote JUnit and integration tests for every release."] },
        { company: "Infobyte Services, Coimbatore", title: "Trainee Engineer", years: "2020 - 2021", points: ["Fixed defects in a courier booking application.", "Wrote SQL reports for the operations team."] },
      ],
      education: "B.E. Computer Science - Anna University, 2016 - 2020",
      projects: ["Library management system with a barcode scanner.", "Contributor to an open-source CSV parser."],
    },
    {
      headline: "Python Developer",
      summary: ["Python developer with 3 years of experience in reporting tools and small web services.", "Likes turning messy spreadsheets into dependable reports."],
      skills: ["Python", "Django", "pandas", "SQL", "Celery", "REST APIs", "Linux"],
      roles: [
        { company: "Ledgerly Software, Ahmedabad", title: "Python Developer", years: "2022 - Present", points: ["Built a Django service that produces GST reports for 900 small businesses.", "Automated the monthly data clean-up with pandas; it used to take two days by hand.", "Added background jobs with Celery for large exports."] },
        { company: "DataNest, Vadodara", title: "Junior Developer", years: "2021 - 2022", points: ["Wrote scripts that import bank statements into the accounting tool.", "Answered support questions about failed imports."] },
      ],
      education: "BCA - Maharaja Sayajirao University, 2018 - 2021",
      projects: ["Expense tracker with charts.", "A Telegram bot that reminds a family about bills."],
    },
  ],
  qa: [
    {
      headline: "QA Engineer",
      summary: ["QA engineer with 4 years of experience testing web and mobile applications.", "Finds the bug, writes it up clearly and checks the fix."],
      skills: ["Manual testing", "Test plans", "Selenium", "Playwright", "Jira", "API testing", "Regression suites"],
      roles: [
        { company: "Medibook Health, Hyderabad", title: "QA Engineer", years: "2022 - Present", points: ["Wrote and ran the test plan for an appointment booking app with 50,000 users.", "Automated 220 regression cases with Playwright; a release check fell from 2 days to 3 hours.", "Reported and tracked 400+ defects in Jira with clear steps to reproduce."] },
        { company: "Softlane Technologies, Hyderabad", title: "Software Tester", years: "2020 - 2022", points: ["Tested an insurance claims portal on five browsers.", "Tested REST APIs with Postman collections."] },
      ],
      education: "B.Sc. Computer Science - Osmania University, 2017 - 2020",
      projects: ["A bug-report template adopted by three teams.", "ISTQB Foundation Level certified."],
    },
    {
      headline: "Automation Tester",
      summary: ["Automation tester with 3 years of experience building test suites that run on every commit.", "Enjoys making slow, flaky tests fast and reliable."],
      skills: ["Cypress", "JavaScript", "Postman", "GitHub Actions", "Performance testing", "SQL", "Test data"],
      roles: [
        { company: "Finvera, Bengaluru", title: "SDET", years: "2023 - Present", points: ["Built the Cypress suite for a loan application flow, 180 tests in 9 minutes.", "Added API contract tests that caught 14 breaking changes before release.", "Ran load tests for the month-end peak."] },
        { company: "Testwise Labs, Mysuru", title: "QA Analyst", years: "2021 - 2023", points: ["Tested a school fee payment portal before each term.", "Kept the test data scripts for four environments."] },
      ],
      education: "B.E. Electronics - VTU, 2017 - 2021",
      projects: ["A Chrome extension that records steps to reproduce.", "Blog on testing flaky UI."],
    },
  ],
  design: [
    {
      headline: "Product Designer",
      summary: ["Product designer with 5 years of experience on B2B dashboards and mobile apps.", "Starts with the user's problem and tests the design before it is built."],
      skills: ["Figma", "User research", "Wireframes", "Prototyping", "Design systems", "Usability testing"],
      roles: [
        { company: "Hirewell, Bengaluru", title: "Product Designer", years: "2022 - Present", points: ["Redesigned the interview scheduling screens; time to schedule fell by 35%.", "Ran 20 user interviews and turned them into three clear problems to solve.", "Built the team's design system in Figma with 60 components."] },
        { company: "Appsmiths, Pune", title: "UI/UX Designer", years: "2019 - 2022", points: ["Designed a food delivery app from wireframes to final screens.", "Ran usability tests with paper prototypes."] },
      ],
      education: "B.Des. Communication Design - MIT Institute of Design, 2015 - 2019",
      projects: ["Case study: a simpler train booking form.", "Icon set of 120 line icons."],
    },
    {
      headline: "UI/UX Designer",
      summary: ["UI/UX designer with 2 years of experience, focused on mobile apps for first-time internet users.", "Cares about readable text and large tap targets."],
      skills: ["Figma", "Adobe XD", "Illustration", "Accessibility", "Interaction design", "Hindi and Gujarati UI"],
      roles: [
        { company: "Kisan Connect, Rajkot", title: "UI/UX Designer", years: "2024 - Present", points: ["Designed a crop-price app in Gujarati and Hindi for farmers.", "Tested screens in three villages and removed two confusing steps.", "Drew 40 illustrations that replace text for low-literacy users."] },
        { company: "Freelance", title: "Graphic Designer", years: "2023 - 2024", points: ["Logos, menus and posters for six local businesses.", "Social media templates for a fitness studio."] },
      ],
      education: "Diploma in Graphic Design - Arena Animation, 2021 - 2023",
      projects: ["A bus timetable poster redesign.", "Typeface study for Gujarati headlines."],
    },
  ],
  fashion: [
    {
      headline: "Fashion Designer",
      summary: ["Fashion designer with 4 years of experience in women's ethnic and festive wear.", "Takes a garment from the first sketch to the finished sample."],
      skills: ["Pattern making", "Draping", "Garment construction", "Embroidery", "Fabric sourcing", "Adobe Illustrator"],
      roles: [
        { company: "Rangrez Studio, Surat", title: "Fashion Designer", years: "2022 - Present", points: ["Designed a 24-piece festive collection that sold out in six weeks.", "Made patterns and supervised stitching for every sample.", "Sourced fabric and zari from Surat's textile market within budget."] },
        { company: "Vastra Boutique, Ahmedabad", title: "Assistant Designer", years: "2020 - 2022", points: ["Took measurements and handled alterations for bridal customers.", "Prepared tech packs for the tailoring unit."] },
      ],
      education: "B.Des. Fashion Design - NIFT Gandhinagar, 2016 - 2020",
      projects: ["Graduate collection inspired by Patola weaving.", "Workshop on upcycling old sarees."],
    },
    {
      headline: "Tailor and Sample Maker",
      summary: ["Tailor with 7 years of experience stitching sample garments for export houses.", "Fast, neat and careful with measurements."],
      skills: ["Stitching", "Tailoring", "Alterations", "Fabric cutting", "Measuring", "Industrial sewing machines"],
      roles: [
        { company: "Threadworks Exports, Tiruppur", title: "Sample Maker", years: "2020 - Present", points: ["Stitches 6 to 8 sample garments a day from the designer's pattern.", "Checks every piece for fit before it goes to the buyer.", "Trained four new tailors on the overlock machine."] },
        { company: "Shree Tailors, Surat", title: "Tailor", years: "2018 - 2020", points: ["Stitched blouses, kurtas and school uniforms to measure.", "Did alterations and repairs at the counter."] },
      ],
      education: "ITI Certificate, Cutting and Sewing - Government ITI Surat, 2017",
      projects: ["Stitched uniforms for a 200-student school in one month."],
    },
  ],
  retail: [
    {
      headline: "Store Sales Associate",
      summary: ["Sales associate with 3 years of experience on the floor of a clothing showroom.", "Friendly with customers and careful at the billing counter."],
      skills: ["Customer service", "Billing counter (POS)", "Stock keeping", "Visual merchandising", "Cash handling", "Hindi, Gujarati, English"],
      roles: [
        { company: "Trendz Fashion Store, Surat", title: "Sales Associate", years: "2022 - Present", points: ["Helped 60 to 80 customers a day find sizes and styles.", "Handled cash, card and UPI payments and tallied the cash every evening.", "Arranged the window display each season; walk-ins rose in festival weeks."] },
        { company: "Big Basket Mart, Navsari", title: "Counter Staff", years: "2021 - 2022", points: ["Billed groceries at the counter and packed orders.", "Counted stock on the shelves every Monday."] },
      ],
      education: "B.Com - Veer Narmad South Gujarat University, 2018 - 2021",
      projects: ["Employee of the month, three times in 2023."],
    },
    {
      headline: "Retail Supervisor",
      summary: ["Retail supervisor with 6 years of experience running a busy store floor.", "Keeps staff, stock and customers moving."],
      skills: ["Team management", "Shift rosters", "Inventory audits", "Customer complaints", "Sales targets", "Training"],
      roles: [
        { company: "Lifestyle Corner, Vadodara", title: "Floor Supervisor", years: "2021 - Present", points: ["Managed a team of 8 floor staff and made the weekly roster.", "Ran the monthly stock audit; shrinkage fell from 2.1% to 0.9%.", "Solved customer complaints at the counter before they became refunds."] },
        { company: "Lifestyle Corner, Vadodara", title: "Sales Executive", years: "2019 - 2021", points: ["Top seller of the footwear section for two years.", "Trained six new joiners."] },
      ],
      education: "BBA - Maharaja Sayajirao University, 2015 - 2018",
      projects: ["Set up the store's first loyalty card desk."],
    },
  ],
  cafe: [
    {
      headline: "Barista",
      summary: ["Barista with 2 years of experience in a specialty coffee shop.", "Quick during the morning rush and good with regulars."],
      skills: ["Espresso", "Latte art", "Customer service", "Opening and closing", "Food safety", "Cash and UPI"],
      roles: [
        { company: "Third Wave Coffee, Ahmedabad", title: "Barista", years: "2024 - Present", points: ["Makes 150 coffees on a busy morning with the same taste every time.", "Opens the cafe, dials in the grinder and checks the milk and pastry stock.", "Remembers regulars' orders; the shop's rating rose to 4.7."] },
        { company: "Chai Point, Ahmedabad", title: "Counter Staff", years: "2023 - 2024", points: ["Took orders and served tea and snacks.", "Kept the counter and kitchen clean to the food safety checklist."] },
      ],
      education: "Higher Secondary (Commerce) - Gujarat Board, 2022",
      projects: ["Second place in a city latte art competition."],
    },
    {
      headline: "Cafe Shift Lead",
      summary: ["Shift lead with 4 years in cafes, two of them running the evening shift.", "Calm when the queue is long."],
      skills: ["Team lead", "Barista training", "Till and cash-up", "Stock orders", "Hygiene", "Rostering"],
      roles: [
        { company: "Brew Room, Pune", title: "Shift Lead", years: "2023 - Present", points: ["Runs the evening shift with 5 staff and closes the till every night.", "Trained 9 new baristas on the espresso machine and the menu.", "Orders coffee beans and milk each week and cut waste by a fifth."] },
        { company: "Brew Room, Pune", title: "Barista", years: "2021 - 2023", points: ["Served coffee and food and handled the weekend rush.", "Created two seasonal drinks that stayed on the menu."] },
      ],
      education: "Diploma in Hotel Management - IHM Pune, 2019 - 2021",
      projects: ["Coffee tasting evenings for regular customers."],
    },
  ],
  writer: [
    {
      headline: "Technical Writer",
      summary: ["Technical writer with 4 years of experience turning complicated software into clear guides.", "Writes for the reader who is in a hurry."],
      skills: ["Documentation", "API guides", "Markdown", "Editing", "Screenshots and diagrams", "Docs-as-code"],
      roles: [
        { company: "Cloudport, Bengaluru", title: "Technical Writer", years: "2022 - Present", points: ["Wrote the developer guide and API reference for a hosting product.", "Rewrote 80 help articles in plain English; support tickets fell by 18%.", "Reviews every release note before it is published."] },
        { company: "EduPress, Delhi", title: "Content Writer", years: "2020 - 2022", points: ["Wrote school science explainers and edited other writers' drafts."] },
      ],
      education: "M.A. English - Delhi University, 2018 - 2020",
      projects: ["A style guide used by a 12-person docs team."],
    },
  ],
  data: [
    {
      headline: "Data Analyst",
      summary: ["Data analyst with 3 years of experience in sales and marketing numbers.", "Explains what the numbers mean, not only what they are."],
      skills: ["SQL", "Python", "pandas", "Power BI", "Excel", "Statistics", "Dashboards"],
      roles: [
        { company: "Freshkart, Gurugram", title: "Data Analyst", years: "2022 - Present", points: ["Built the weekly sales dashboard in Power BI for 14 city managers.", "Found the delivery slots that lost money; changing them saved 6% in costs.", "Writes SQL and Python for ad-hoc analysis requests."] },
        { company: "Insight Bridge, Noida", title: "Research Associate", years: "2021 - 2022", points: ["Cleaned survey data in Excel and wrote the summary reports."] },
      ],
      education: "B.Sc. Statistics - Banaras Hindu University, 2018 - 2021",
      projects: ["Analysis of five years of monsoon rainfall data.", "Kaggle notebook on customer churn."],
    },
  ],
  fresher: [
    {
      headline: "Engineering Graduate",
      summary: ["Fresh computer engineering graduate looking for a trainee role.", "Strong fundamentals and a habit of finishing what was started."],
      skills: ["C++", "Java", "Data structures", "SQL", "Problem solving", "Git"],
      roles: [
        { company: "TechNova Solutions, Ahmedabad", title: "Summer Intern", years: "2025", points: ["Built an attendance module in Java for the company's internal tool.", "Fixed 15 bugs raised by the testing team."] },
        { company: "College Technical Fest", title: "Event Coordinator", years: "2024", points: ["Coordinated a coding contest with 200 participants."] },
      ],
      education: "B.E. Computer Engineering - Gujarat Technological University, 2022 - 2026 (CGPA 8.9)",
      projects: ["Final-year project: bus pass system with QR codes.", "Solved 350 problems on a coding practice site."],
    },
    {
      headline: "MCA Graduate",
      summary: ["MCA graduate interested in data and machine learning.", "Comfortable with numbers and with explaining them."],
      skills: ["Python", "Machine learning basics", "SQL", "Statistics", "Excel", "Presentation"],
      roles: [
        { company: "DataSpark Analytics, Surat", title: "Intern", years: "2025", points: ["Cleaned sales data and built a demand forecast for a textile trader.", "Presented the findings to the owner in Gujarati."] },
        { company: "University Department", title: "Teaching Assistant", years: "2024 - 2025", points: ["Helped first-year students in the database lab."] },
      ],
      education: "MCA - Veer Narmad South Gujarat University, 2023 - 2025 (CGPA 9.1)",
      projects: ["Dissertation: predicting student drop-out from attendance data.", "A crop disease classifier from leaf photos."],
    },
  ],
};

/** The field a job hires for, from its title. */
function fieldOf(jobTitle: string): keyof typeof BACKGROUNDS {
  const t = jobTitle.toLowerCase();
  if (/react|frontend|front-end/.test(t)) return "frontend";
  if (/backend|node/.test(t)) return "backend";
  if (/\bqa\b|test/.test(t)) return "qa";
  if (/fashion/.test(t)) return "fashion";
  if (/designer|design/.test(t)) return "design";
  if (/store|sales/.test(t)) return "retail";
  if (/barista|cafe/.test(t)) return "cafe";
  if (/writer/.test(t)) return "writer";
  if (/data|analyst/.test(t)) return "data";
  return "fresher";
}

/** Something each person did besides their job — one each, so no two resumes are the same page. */
const EXTRAS = [
  "Volunteer teacher: taught maths to 30 children at a weekend school for two years.",
  "Ran the help desk of a college festival and answered ticket questions from 2,000 visitors.",
  "Treasurer of the hostel committee: kept the accounts and collected fees from 120 residents.",
  "Captain of the university cricket team; organised two inter-college tournaments.",
  "Wrote a weekly technology column for the college magazine.",
  "Worked weekends at the family's grocery shop: billing, stock and home deliveries.",
  "Organised three blood donation camps with more than 300 donors.",
  "Translated a mobile app's screens into Gujarati and Hindi as a volunteer.",
  "Mentored 12 juniors through their campus placement interviews.",
  "Runs a YouTube channel that teaches Excel, with 8,000 subscribers.",
  "Photographer at weddings and events on weekends.",
  "State-level chess player; coaches beginners at a local club.",
];

const jobOf = (jobId: string) => mockJobs.find((j) => j.id === jobId);
const fieldOfApplication = (a: { jobId: string }) => fieldOf(jobOf(a.jobId)?.title ?? "");
/** HireLens Labs (the first demo company) hires for software; the others don't. */
const techCompany = mockJobs[0]?.companyId;

interface Person {
  name: string;
  email: string;
  background: Background;
  extra: string;
}

/**
 * One background per candidate, the same in every file of theirs: the field
 * of a job they applied to — a non-software job first, so the shop and the
 * cafe get applicants of their own kind. People of one field take its
 * variants in turn, and everyone gets a different "also" line.
 */
function demoPeople(): Map<string, Omit<Person, "name" | "email">> {
  const out = new Map<string, Omit<Person, "name" | "email">>();
  const taken = new Map<string, number>();
  const candidates = [...new Set([...mockApplications.map((a) => a.candidateId), ...mockProfiles.map((p) => p.userId)])].sort();
  candidates.forEach((candidateId, order) => {
    const applied = mockApplications.filter((a) => a.candidateId === candidateId);
    const chosen = applied.find((a) => jobOf(a.jobId)?.companyId !== techCompany) ?? applied[0];
    const field = chosen ? fieldOfApplication(chosen) : "fresher";
    const options = BACKGROUNDS[field]!;
    const turn = taken.get(field) ?? 0;
    taken.set(field, turn + 1);
    out.set(candidateId, { background: options[turn % options.length]!, extra: EXTRAS[order % EXTRAS.length]! });
  });
  return out;
}

/** A one-page resume that passes the app's own checks (contact, sections, text). */
async function resumePdf(p: Person): Promise<Uint8Array> {
  const b = p.background;
  const doc = await PDFDocument.create();
  doc.setTitle(`${p.name} — resume`);
  doc.setCreationDate(new Date(0));
  doc.setModificationDate(new Date(0));
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595, 842]);
  let y = 786;
  const draw = (text: string, size: number, font: typeof regular, gap: number) => {
    page.drawText(text, { x: 50, y, size, font, color: rgb(0.12, 0.13, 0.2) });
    y -= size + gap;
  };
  /** One line, or two when it is too long for the page (broken at a space). */
  const line = (text: string, size = 10, font = regular, gap = 5) => {
    const max = Math.floor(940 / size);
    if (text.length <= max) return draw(text, size, font, gap);
    const at = text.lastIndexOf(" ", max);
    draw(text.slice(0, at), size, font, 3);
    draw(`  ${text.slice(at + 1)}`, size, font, gap);
  };
  const section = (title: string) => {
    y -= 8;
    line(title.toUpperCase(), 11, bold, 7);
  };
  line(p.name, 22, bold, 10);
  line(`${b.headline} | ${p.email} | +91 98765 43210`);
  section("Summary");
  for (const s of b.summary) line(s);
  section("Skills");
  line(b.skills.join(", "));
  section("Experience");
  for (const role of b.roles) {
    line(`${role.title} - ${role.company} (${role.years})`, 10, bold);
    for (const point of role.points) line(`- ${point}`);
    y -= 3;
  }
  section("Education");
  line(b.education);
  section("Projects");
  for (const project of b.projects) line(`- ${project}`);
  section("Also");
  line(`- ${p.extra}`);
  return doc.save();
}

const refresh = process.argv.includes("--refresh");
const prisma = seedPrisma();
try {
  await assertNotProduction(prisma, nodeEnvOf(), "upload demo resume files");
  const storage = createS3Storage(config.storage);
  const users = new Map(mockUsers.map((u) => [u.id, u]));
  const people = demoPeople();
  const fallback = { background: BACKGROUNDS.fresher![0]!, extra: EXTRAS[0]! };
  const keys = new Map<string, string>(); // object key → candidate id
  for (const a of mockApplications) if (a.resume) keys.set(a.resume.key, a.candidateId);
  for (const p of mockProfiles) if (p.resume) keys.set(p.resume.key, p.userId);

  let written = 0;
  let kept = 0;
  let skipped = 0;
  for (const [key, candidateId] of keys) {
    // Only for rows the demo seed really wrote.
    if (!(await prisma.resume.findUnique({ where: { key }, select: { id: true } }))) {
      skipped++;
      continue;
    }
    if (!refresh && (await storage.head(key))) {
      kept++;
      continue;
    }
    const user = users.get(candidateId);
    await storage.put(
      key,
      await resumePdf({
        name: user?.name ?? "Demo Candidate",
        email: user?.email ?? "candidate@example.com",
        ...(people.get(candidateId) ?? fallback),
      }),
      "application/pdf"
    );
    written++;
  }
  console.log(
    `✔ demo resume files (${config.storage.prefix}/): ${written} ${refresh ? "written again" : "uploaded"}, ${kept} already there` +
      (skipped ? `, ${skipped} without a row (run \`bun run db:seed\` first)` : "") +
      (refresh && written ? "\n  Next: bun run ai:embed --reread (search by meaning reads the new text)" : "")
  );
} catch (err) {
  console.error(`✖ ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
