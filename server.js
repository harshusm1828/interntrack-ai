const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Load .env file if present (zero external dependencies)
function loadEnvFile() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (key && !(key in process.env)) process.env[key] = val;
  }
}
loadEnvFile();

const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

async function callGemini(prompt) {
  if (!GEMINI_API_KEY) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.4, maxOutputTokens: 500 }
      })
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
const PUBLIC_DIR = path.join(__dirname, 'public');
const SEED_DATA_DIR = path.join(__dirname, 'data');
const DATA_DIR = process.env.VERCEL ? '/tmp/interntrack-data' : SEED_DATA_DIR;

if (process.env.VERCEL) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  for (const file of ['opportunities.json', 'applications.json', 'users.json']) {
    const dest = path.join(DATA_DIR, file);
    const src = path.join(SEED_DATA_DIR, file);
    if (!fs.existsSync(dest) && fs.existsSync(src)) {
      fs.copyFileSync(src, dest);
    }
  }
}

const OPPORTUNITIES_FILE = path.join(DATA_DIR, 'opportunities.json');
const APPLICATIONS_FILE = path.join(DATA_DIR, 'applications.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const SESSION_COOKIE = 'it_session';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const SESSION_SECRET = process.env.SESSION_SECRET || 'interntrack-ai-session-secret-2026';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

const ACTION_VERBS = [
  'built', 'developed', 'designed', 'implemented', 'created', 'optimized',
  'engineered', 'automated', 'deployed', 'analyzed', 'led', 'improved',
  'reduced', 'increased', 'launched', 'integrated', 'tested', 'architected'
];

const CORE_SECTIONS = ['education', 'skills', 'projects', 'experience'];

const INTERVIEW_BANK = {
  fullstack: {
    label: 'Full-Stack & Web Development',
    questions: [
      {
        question: 'Explain how a frontend React/JS app communicates with a REST API backend.',
        focus: 'HTTP methods, JSON payloads, status codes, async/await, and CORS.',
        sampleTip: 'Mention GET/POST/PUT/DELETE, fetch(), handling loading/error states, and status codes like 200, 201, 400, 404, 500.'
      },
      {
        question: 'What is the difference between localStorage, sessionStorage, and HttpOnly cookies?',
        focus: 'Security (XSS/CSRF), persistence, and automatic transmission.',
        sampleTip: 'Explain that HttpOnly cookies cannot be read by JavaScript (protecting session tokens from XSS).'
      },
      {
        question: 'Describe a project where you fixed a tough bug or performance bottleneck.',
        focus: 'STAR Method (Situation, Task, Action, Result)',
        sampleTip: 'Quantify the result—for example, "reduced API response time by 40% by indexing the SQL column."'
      },
      {
        question: 'What is CORS and why do browsers enforce it?',
        focus: 'Same-Origin Policy, Access-Control-Allow-Origin, preflight OPTIONS.',
        sampleTip: 'Clarify that CORS is a browser security mechanism controlling cross-origin requests.'
      }
    ],
    quiz: [
      {
        question: 'Which HTTP status code indicates a resource was successfully created?',
        options: ['200 OK', '201 Created', '204 No Content', '301 Moved Permanently'],
        correctIndex: 1,
        explanation: '201 Created is returned after a successful POST request creates a new resource.'
      },
      {
        question: 'Why are HttpOnly cookies preferred over localStorage for storing auth tokens?',
        options: [
          'They have unlimited storage capacity',
          'They cannot be accessed via client-side JavaScript (XSS protection)',
          'They never expire',
          'They work without HTTP headers'
        ],
        correctIndex: 1,
        explanation: 'HttpOnly prevents document.cookie from reading the token, mitigating XSS token theft.'
      },
      {
        question: 'Which HTTP method is idempotent and typically used to replace/update a resource?',
        options: ['POST', 'PUT', 'CONNECT', 'TRACE'],
        correctIndex: 1,
        explanation: 'PUT is idempotent—repeating the same PUT request yields the same server state.'
      },
      {
        question: 'What does Event Delegation in JavaScript rely on?',
        options: ['Event Capturing only', 'Event Bubbling', 'Web Workers', 'Shadow DOM'],
        correctIndex: 1,
        explanation: 'Event delegation attaches one listener to a parent element and handles child events as they bubble up.'
      }
    ]
  },
  ai_data: {
    label: 'AI, Machine Learning & Data Science',
    questions: [
      {
        question: 'How do you handle missing values and outliers before training an ML model?',
        focus: 'Data cleaning, imputation strategies, and feature scaling.',
        sampleTip: 'Explain mean/median imputation, dropping sparse columns, and why scaling matters for distance-based models.'
      },
      {
        question: 'What is overfitting and how do you prevent it?',
        focus: 'Bias-variance tradeoff, cross-validation, regularization.',
        sampleTip: 'Mention train/validation splits, k-fold cross-validation, L1/L2 regularization, and keeping models simple.'
      },
      {
        question: 'When should you use Precision/Recall/F1-Score instead of Accuracy?',
        focus: 'Imbalanced datasets, false positives vs. false negatives.',
        sampleTip: 'Use fraud detection or medical screening as examples where accuracy is misleading.'
      },
      {
        question: 'Walk me through a data analysis or ML project on your resume.',
        focus: 'Problem statement, dataset, metric chosen, and business impact.',
        sampleTip: 'Always justify why you picked a model and how you evaluated it on unseen test data.'
      }
    ],
    quiz: [
      {
        question: 'Which metric is best when evaluating a classifier on a heavily imbalanced dataset?',
        options: ['Raw Accuracy', 'F1-Score / PR-AUC', 'Mean Squared Error', 'R-Squared'],
        correctIndex: 1,
        explanation: 'F1-Score balances Precision and Recall, avoiding the trap of high accuracy by predicting only the majority class.'
      },
      {
        question: 'Which technique reduces overfitting by adding a penalty proportional to the square of weights?',
        options: ['L1 (Lasso)', 'L2 (Ridge)', 'One-Hot Encoding', 'Min-Max Scaling'],
        correctIndex: 1,
        explanation: 'L2 (Ridge) regularization penalizes large weights using their squared magnitude.'
      },
      {
        question: 'What is the main purpose of k-fold cross-validation?',
        options: [
          'Speed up GPU training',
          'Estimate model generalization across multiple train/validation splits',
          'Increase dataset size',
          'Remove duplicate rows'
        ],
        correctIndex: 1,
        explanation: 'k-fold CV evaluates the model across k different folds to get a reliable generalization estimate.'
      },
      {
        question: 'In NLP, what does TF-IDF measure?',
        options: [
          'Sentence grammar correctness',
          'How important a word is to a document relative to a corpus',
          'Audio frequency of speech',
          'Neural network layer depth'
        ],
        correctIndex: 1,
        explanation: 'TF-IDF weighs term frequency against inverse document frequency to highlight distinctive keywords.'
      }
    ]
  },
  dsa: {
    label: 'Data Structures & Algorithms (DSA)',
    questions: [
      {
        question: 'Explain the time and space complexity of Hash Maps and when collisions happen.',
        focus: 'O(1) average lookup, O(n) worst case, chaining vs. open addressing.',
        sampleTip: 'Discuss load factor and how good hash functions distribute keys uniformly.'
      },
      {
        question: 'When would you choose BFS over DFS on a graph or tree?',
        focus: 'Shortest path in unweighted graphs vs. cycle detection / backtracking.',
        sampleTip: 'BFS finds the shortest path in unweighted graphs using a Queue; DFS uses Recursion/Stack.'
      },
      {
        question: 'How does the Two-Pointer or Sliding Window pattern optimize array problems?',
        focus: 'Reducing O(n^2) brute force to O(n) time.',
        sampleTip: 'Give a quick example like finding the longest substring without repeating characters.'
      },
      {
        question: 'What is Dynamic Programming and how is Memoization different from Tabulation?',
        focus: 'Overlapping subproblems, optimal substructure, top-down vs. bottom-up.',
        sampleTip: 'Mention caching recursive calls (top-down) vs. filling a DP table iteratively (bottom-up).'
      }
    ],
    quiz: [
      {
        question: 'What is the worst-case time complexity of Binary Search on a sorted array of size n?',
        options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
        correctIndex: 1,
        explanation: 'Binary Search halves the search space each step, resulting in O(log n) worst-case time.'
      },
      {
        question: 'Which data structure is used internally by Breadth-First Search (BFS)?',
        options: ['Stack', 'Queue', 'Min-Heap', 'Trie'],
        correctIndex: 1,
        explanation: 'BFS explores nodes level by level using a FIFO Queue.'
      },
      {
        question: 'Which sorting algorithm has guaranteed O(n log n) worst-case time complexity?',
        options: ['Quick Sort', 'Bubble Sort', 'Merge Sort', 'Insertion Sort'],
        correctIndex: 2,
        explanation: 'Merge Sort always divides and merges in O(n log n) time, whereas Quick Sort can degrade to O(n^2).'
      },
      {
        question: 'In a Min-Heap, where is the smallest element always located?',
        options: ['At the rightmost leaf', 'At the root (index 0)', 'At the middle index', 'At the leftmost leaf'],
        correctIndex: 1,
        explanation: 'By the heap property, every parent is <= its children, so the minimum is always at the root.'
      }
    ]
  },
  dbms_sql: {
    label: 'DBMS, SQL & System Design',
    questions: [
      {
        question: 'Explain ACID properties in relational databases with a real-world example.',
        focus: 'Atomicity, Consistency, Isolation, Durability (e.g., bank transfer).',
        sampleTip: 'Walk through a UPI/bank transfer where debit + credit must either both succeed or both roll back.'
      },
      {
        question: 'What is the difference between INNER JOIN, LEFT JOIN, and a subquery?',
        focus: 'Row matching, NULL preservation, and query readability/performance.',
        sampleTip: 'Explain how LEFT JOIN keeps unmatched rows from the left table with NULLs on the right.'
      },
      {
        question: 'How do database indexes speed up SELECT queries, and what is the tradeoff?',
        focus: 'B-Tree structure, faster reads vs. slower INSERT/UPDATE and extra storage.',
        sampleTip: 'Compare an index to a book’s table of contents.'
      },
      {
        question: 'What is Database Normalization (1NF, 2NF, 3NF) and when might you denormalize?',
        focus: 'Eliminating redundancy vs. optimizing read-heavy analytics.',
        sampleTip: 'Mention reducing update anomalies in 3NF and denormalizing only when join overhead hurts reads.'
      }
    ],
    quiz: [
      {
        question: 'Which SQL clause filters groups AFTER aggregation (like COUNT or SUM)?',
        options: ['WHERE', 'HAVING', 'ORDER BY', 'GROUP BY'],
        correctIndex: 1,
        explanation: 'WHERE filters rows before grouping; HAVING filters aggregated groups.'
      },
      {
        question: 'What does the "A" in ACID stand for?',
        options: ['Availability', 'Atomicity', 'Authentication', 'Asynchronous'],
        correctIndex: 1,
        explanation: 'Atomicity ensures a transaction is all-or-nothing.'
      },
      {
        question: 'Which key uniquely identifies each record in a table and cannot be NULL?',
        options: ['Foreign Key', 'Primary Key', 'Candidate Key', 'Composite Index'],
        correctIndex: 1,
        explanation: 'A Primary Key enforces both uniqueness and NOT NULL constraints.'
      },
      {
        question: 'What is a Foreign Key used for?',
        options: [
          'Encrypting passwords',
          'Linking a row in one table to a Primary Key in another table',
          'Sorting rows alphabetically',
          'Compressing table storage'
        ],
        correctIndex: 1,
        explanation: 'Foreign keys enforce referential integrity between related tables.'
      }
    ]
  },
  cloud_devops: {
    label: 'Cloud, Git & DevOps',
    questions: [
      {
        question: 'What is the difference between a Docker container and a Virtual Machine (VM)?',
        focus: 'Shared host OS kernel vs. full guest OS, startup speed, footprint.',
        sampleTip: 'Containers virtualize at the OS level (lightweight, seconds to boot); VMs virtualize hardware.'
      },
      {
        question: 'Explain a clean Git workflow (branching, pull requests, merge vs. rebase).',
        focus: 'Feature branches, code review, resolving merge conflicts.',
        sampleTip: 'Mention keeping main deployable and never force-pushing shared branches.'
      },
      {
        question: 'What is CI/CD and why do engineering teams automate it?',
        focus: 'Automated testing, linting, building, and zero-downtime deployments.',
        sampleTip: 'Explain how CI catches bugs early on every PR and CD ships verified builds faster.'
      },
      {
        question: 'What happens behind the scenes when you type a URL into a browser?',
        focus: 'DNS lookup, TCP/TLS handshake, HTTP request, server response, DOM render.',
        sampleTip: 'Keep it structured step-by-step from DNS -> TCP/TLS -> HTTP -> Browser rendering.'
      }
    ],
    quiz: [
      {
        question: 'Which Git command creates a new branch AND switches to it immediately?',
        options: ['git branch new-feature', 'git checkout -b new-feature', 'git merge new-feature', 'git clone new-feature'],
        correctIndex: 1,
        explanation: 'git checkout -b <branch> (or git switch -c <branch>) creates and switches in one step.'
      },
      {
        question: 'Which file defines the steps to build a Docker image?',
        options: ['docker-compose.yml', 'Dockerfile', 'package.json', '.gitignore'],
        correctIndex: 1,
        explanation: 'A Dockerfile contains instructions (FROM, COPY, RUN, CMD) to build an image.'
      },
      {
        question: 'What does DNS stand for in networking?',
        options: ['Dynamic Network Service', 'Domain Name System', 'Data Node Storage', 'Distributed Name Server'],
        correctIndex: 1,
        explanation: 'DNS translates human-readable domain names (like tcs.com) into IP addresses.'
      },
      {
        question: 'In CI/CD, what does "CI" stand for?',
        options: ['Cloud Infrastructure', 'Continuous Integration', 'Container Isolation', 'Code Inspection'],
        correctIndex: 1,
        explanation: 'Continuous Integration automatically builds and tests code changes on every commit/PR.'
      }
    ]
  },
  behavioral: {
    label: 'HR & Behavioral (STAR Method)',
    questions: [
      {
        question: 'Tell me about yourself and why you are interested in this internship/role.',
        focus: 'Present -> Past -> Future formula (60-90 seconds).',
        sampleTip: 'Connect your degree & top 2 projects directly to the skills listed in the job description.'
      },
      {
        question: 'Tell me about a time you worked in a team and faced a disagreement.',
        focus: 'Empathy, communication, data-driven resolution.',
        sampleTip: 'Focus on how you listened to the other perspective and aligned on a shared goal.'
      },
      {
        question: 'How do you manage deadlines when balancing college coursework and projects?',
        focus: 'Prioritization, time-blocking, and breaking tasks into milestones.',
        sampleTip: 'Give a concrete example using tools like Kanban boards, calendars, or Git milestones.'
      },
      {
        question: 'What is a mistake or failure you made in a project, and what did you learn?',
        focus: 'Ownership, accountability, and concrete process improvement.',
        sampleTip: 'Never blame teammates—state the mistake clearly and show what safeguard you added afterward.'
      }
    ],
    quiz: [
      {
        question: 'What does the "R" in the STAR interview method stand for?',
        options: ['Requirement', 'Result', 'Research', 'Review'],
        correctIndex: 1,
        explanation: 'STAR stands for Situation, Task, Action, and Result (ideally quantified).'
      },
      {
        question: 'When asked "What is your biggest weakness?", what is the strongest approach?',
        options: [
          'Say "I have no weaknesses"',
          'State a genuine skill gap and the concrete steps you are taking to improve it',
          'Say "I work too hard"',
          'Blame past professors'
        ],
        correctIndex: 1,
        explanation: 'Self-awareness plus an active improvement plan shows maturity and growth mindset.'
      },
      {
        question: 'How long should your "Tell me about yourself" answer ideally be?',
        options: ['10 seconds', '60 to 90 seconds', '5 to 7 minutes', '15 minutes'],
        correctIndex: 1,
        explanation: 'A concise 60–90 second pitch keeps the interviewer engaged and leaves time for follow-ups.'
      },
      {
        question: 'At the end of an interview, when asked "Do you have any questions for us?", you should:',
        options: [
          'Say "No, everything was covered"',
          'Ask thoughtful questions about the team, projects, or mentorship',
          'Immediately ask about vacation days only',
          'End the call early'
        ],
        correctIndex: 1,
        explanation: 'Asking thoughtful questions demonstrates genuine curiosity and preparation.'
      }
    ]
  }
};

function readJson(filePath, fallback = []) {
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, key] = String(stored || '').split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    branch: user.branch || '',
    year: user.year || '',
    active: user.active !== false
  };
}

function ensureDefaultUsers() {
  const existing = readJson(USERS_FILE, null);
  if (Array.isArray(existing) && existing.length > 0) return;

  const seededUsers = [
    {
      id: 'user-admin',
      name: 'Placement Admin',
      email: 'admin@interntrack.ai',
      role: 'admin',
      branch: 'Placement Cell',
      year: 'Admin',
      active: true,
      passwordHash: hashPassword('Admin@123'),
      createdAt: new Date().toISOString()
    },
    {
      id: 'user-student-1',
      name: 'Aarav Sharma',
      email: 'student@interntrack.ai',
      role: 'student',
      branch: 'Computer Science',
      year: '3rd Year',
      active: true,
      passwordHash: hashPassword('Student@123'),
      createdAt: new Date().toISOString()
    }
  ];
  writeJson(USERS_FILE, seededUsers);
}

ensureDefaultUsers();

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    cookies[key] = val;
  });
  return cookies;
}

function signSessionPayload(user) {
  const payloadObj = {
    ...sanitizeUser(user),
    exp: Date.now() + SESSION_TTL_MS
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

function createSession(user) {
  return signSessionPayload(user);
}

function destroySession() {
  // Stateless signed cookie is cleared via Set-Cookie Max-Age=0
}

function getAuthenticatedUser(req) {
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE];
  if (!token || !token.includes('.')) return null;

  const [payloadB64, sig] = token.split('.');
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8'));
  } catch {
    return null;
  }
  if (!parsed || parsed.exp < Date.now()) return null;

  const users = readJson(USERS_FILE, []);
  const user = users.find((u) => u.id === parsed.id);
  if (user) {
    if (user.active === false) return null;
    return user;
  }
  // Fallback to signed token claims if serverless instance cold-started
  return parsed.active === false ? null : parsed;
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    ...extraHeaders
  });
  res.end(JSON.stringify(payload));
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1e6) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!body.trim()) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function normalizeSkill(skill) {
  return String(skill || '').trim().toLowerCase();
}

function computeOpportunityMatches(opportunities, userSkills, targetRole) {
  const normalizedUserSkills = userSkills.map(normalizeSkill).filter(Boolean);
  const roleTokens = normalizeSkill(targetRole).split(/\s+/).filter(Boolean);

  return opportunities
    .map((opp) => {
      const requiredSkills = opp.skills || [];
      const matchedSkills = [];
      const missingSkills = [];

      for (const reqSkill of requiredSkills) {
        const normReq = normalizeSkill(reqSkill);
        const isMatch = normalizedUserSkills.some(
          (u) => u === normReq || u.includes(normReq) || normReq.includes(u)
        );
        if (isMatch) {
          matchedSkills.push(reqSkill);
        } else {
          missingSkills.push(reqSkill);
        }
      }

      const skillRatio = requiredSkills.length > 0 ? matchedSkills.length / requiredSkills.length : 0;
      const titleLower = opp.title.toLowerCase();
      const roleMatchCount = roleTokens.filter((token) => titleLower.includes(token)).length;
      const roleBonus = roleTokens.length > 0 ? Math.min(15, (roleMatchCount / roleTokens.length) * 15) : 0;

      // Base score weighted 85% on skills + 15% on target role alignment
      const rawScore = Math.round(skillRatio * 85 + roleBonus);
      const matchScore = normalizedUserSkills.length === 0 && roleTokens.length === 0
        ? 50
        : Math.min(99, Math.max(15, rawScore));

      let aiReason = '';
      if (matchedSkills.length === requiredSkills.length && requiredSkills.length > 0) {
        aiReason = 'Strong fit! You already cover all core required skills for this role.';
      } else if (matchedSkills.length > 0) {
        aiReason = `Good alignment on ${matchedSkills.join(', ')}. Learning ${missingSkills.slice(0, 2).join(' & ')} will boost your odds.`;
      } else {
        aiReason = `Stretch role — add foundational skills like ${missingSkills.slice(0, 3).join(', ')} to qualify.`;
      }

      return {
        ...opp,
        matchScore,
        matchedSkills,
        missingSkills,
        aiReason
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore);
}

function analyzeResume(resumeText, targetOpportunity) {
  const text = String(resumeText || '');
  const lower = text.toLowerCase();
  const words = text.trim().split(/\s+/).filter(Boolean);

  // 1. Check core resume sections
  const foundSections = CORE_SECTIONS.filter((sec) => lower.includes(sec));
  const sectionScore = Math.round((foundSections.length / CORE_SECTIONS.length) * 25);

  // 2. Check strong action verbs
  const foundVerbs = ACTION_VERBS.filter((verb) => new RegExp(`\\b${verb}\\b`, 'i').test(text));
  const verbScore = Math.min(20, foundVerbs.length * 4);

  // 3. Check quantified achievements (numbers, percentages, metrics)
  const metricMatches = text.match(/\b\d+(\.\d+)?(%|\+|x|k|ms|s)?\b/gi) || [];
  const metricScore = Math.min(20, metricMatches.length * 4);

  // 4. Length & readability check (ideal student resume: 180 - 700 words)
  let lengthScore = 0;
  if (words.length >= 150 && words.length <= 750) lengthScore = 15;
  else if (words.length >= 60) lengthScore = 8;

  // 5. Target role skill keywords (or general tech keywords if no role selected)
  const targetKeywords = targetOpportunity && targetOpportunity.skills
    ? targetOpportunity.skills
    : ['JavaScript', 'Python', 'SQL', 'Git', 'HTML', 'CSS', 'React', 'Node.js', 'Java', 'REST API'];

  const matchedKeywords = [];
  const missingKeywords = [];
  for (const kw of targetKeywords) {
    if (lower.includes(kw.toLowerCase())) matchedKeywords.push(kw);
    else missingKeywords.push(kw);
  }
  const keywordScore = targetKeywords.length > 0
    ? Math.round((matchedKeywords.length / targetKeywords.length) * 20)
    : 10;

  const atsScore = Math.min(100, sectionScore + verbScore + metricScore + lengthScore + keywordScore);

  const suggestions = [];
  if (foundSections.length < CORE_SECTIONS.length) {
    const missingSecs = CORE_SECTIONS.filter((s) => !foundSections.includes(s));
    suggestions.push(`Add clear section headings for: ${missingSecs.join(', ')}.`);
  }
  if (foundVerbs.length < 3) {
    suggestions.push('Start bullet points with strong action verbs like "Built", "Optimized", "Implemented", or "Automated".');
  }
  if (metricMatches.length < 2) {
    suggestions.push('Quantify your impact with numbers (e.g., "Improved load time by 35%" or "Built 3 REST APIs").');
  }
  if (missingKeywords.length > 0) {
    suggestions.push(`Consider adding missing target skills if you know them: ${missingKeywords.slice(0, 4).join(', ')}.`);
  }
  if (words.length < 120) {
    suggestions.push('Your resume text is quite short. Expand on 2–3 key academic or personal projects.');
  }
  if (suggestions.length === 0) {
    suggestions.push('Great job! Your resume has strong structure, metrics, and keyword alignment.');
  }

  return {
    atsScore,
    wordCount: words.length,
    breakdown: {
      sections: `${foundSections.length}/${CORE_SECTIONS.length}`,
      actionVerbs: foundVerbs.length,
      metricsFound: metricMatches.length,
      keywordMatch: `${matchedKeywords.length}/${targetKeywords.length}`
    },
    matchedKeywords,
    missingKeywords,
    suggestions
  };
}

function serveStaticFile(reqPath, res) {
  const safePath = reqPath === '/' ? '/index.html' : reqPath;
  const fullPath = path.normalize(path.join(PUBLIC_DIR, safePath));

  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(content);
  });
}

const requestHandler = async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const rewrittenPath = urlObj.searchParams.get('__path');
  const pathname = rewrittenPath ? `/api/${rewrittenPath}` : urlObj.pathname;

  try {
    // -------------------- AUTH ROUTES --------------------
    if (pathname === '/api/auth/register' && req.method === 'POST') {
      const body = await parseBody(req);
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const branch = String(body.branch || '').trim();
      const year = String(body.year || '').trim();

      if (!name || !email || password.length < 6) {
        return sendJson(res, 400, { error: 'Name, valid email, and password (min 6 chars) are required.' });
      }

      const users = readJson(USERS_FILE, []);
      if (users.some((u) => u.email.toLowerCase() === email)) {
        return sendJson(res, 409, { error: 'An account with this email already exists.' });
      }

      const newUser = {
        id: `user-${Date.now()}`,
        name,
        email,
        role: 'student', // Self-registration is strictly student-only
        branch: branch || 'General',
        year: year || 'Student',
        active: true,
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString()
      };
      users.push(newUser);
      writeJson(USERS_FILE, users);

      const token = createSession(newUser);
      const secureFlag = process.env.VERCEL ? '; Secure' : '';
      return sendJson(
        res,
        201,
        { user: sanitizeUser(newUser) },
        { 'Set-Cookie': `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400${secureFlag}` }
      );
    }

    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const body = await parseBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');

      const users = readJson(USERS_FILE, []);
      const user = users.find((u) => u.email.toLowerCase() === email);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        return sendJson(res, 401, { error: 'Invalid email or password.' });
      }
      if (user.active === false) {
        return sendJson(res, 403, { error: 'Your account has been deactivated by the administrator.' });
      }

      const token = createSession(user);
      const secureFlag = process.env.VERCEL ? '; Secure' : '';
      return sendJson(
        res,
        200,
        { user: sanitizeUser(user) },
        { 'Set-Cookie': `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400${secureFlag}` }
      );
    }

    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      const cookies = parseCookies(req);
      destroySession(cookies[SESSION_COOKIE]);
      return sendJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0` }
      );
    }

    if (pathname === '/api/auth/me' && req.method === 'GET') {
      const user = getAuthenticatedUser(req);
      if (!user) return sendJson(res, 401, { error: 'Not authenticated' });
      return sendJson(res, 200, { user: sanitizeUser(user) });
    }

    // -------------------- PROTECTED API GATE --------------------
    if (pathname.startsWith('/api/')) {
      const currentUser = getAuthenticatedUser(req);
      if (!currentUser) {
        return sendJson(res, 401, { error: 'Authentication required. Please sign in.' });
      }

      // Admin-only gate
      if (pathname.startsWith('/api/admin/')) {
        if (currentUser.role !== 'admin') {
          return sendJson(res, 403, { error: 'Forbidden: Admin access only.' });
        }

        if (pathname === '/api/admin/overview' && req.method === 'GET') {
          const users = readJson(USERS_FILE, []);
          const opportunities = readJson(OPPORTUNITIES_FILE, []);
          const applications = readJson(APPLICATIONS_FILE, []);

          const students = users
            .filter((u) => u.role === 'student')
            .map((u) => ({
              ...sanitizeUser(u),
              createdAt: u.createdAt || '',
              applicationCount: applications.filter((a) => a.userId === u.id).length
            }));

          return sendJson(res, 200, {
            stats: {
              totalStudents: students.length,
              activeStudents: students.filter((s) => s.active).length,
              totalOpportunities: opportunities.length,
              totalApplications: applications.length,
              totalInterviews: applications.filter((a) => a.status === 'Interview').length,
              totalOffers: applications.filter((a) => a.status === 'Offer').length
            },
            students,
            opportunities
          });
        }

        if (pathname.startsWith('/api/admin/students/') && req.method === 'PATCH') {
          const studentId = pathname.split('/').pop();
          const body = await parseBody(req);
          const users = readJson(USERS_FILE, []);
          const idx = users.findIndex((u) => u.id === studentId && u.role === 'student');
          if (idx === -1) return sendJson(res, 404, { error: 'Student not found.' });

          users[idx].active = typeof body.active === 'boolean' ? body.active : !users[idx].active;
          writeJson(USERS_FILE, users);
          return sendJson(res, 200, sanitizeUser(users[idx]));
        }

        if (pathname === '/api/admin/opportunities' && req.method === 'POST') {
          const body = await parseBody(req);
          if (!body.title || !body.company) {
            return sendJson(res, 400, { error: 'Title and Company are required.' });
          }
          const opportunities = readJson(OPPORTUNITIES_FILE, []);
          const skills = Array.isArray(body.skills)
            ? body.skills.map((s) => String(s).trim()).filter(Boolean)
            : String(body.skills || '').split(',').map((s) => s.trim()).filter(Boolean);

          const newOpp = {
            id: `opp-${Date.now()}`,
            title: String(body.title).trim(),
            company: String(body.company).trim(),
            type: body.type || 'Internship',
            mode: body.mode || 'Remote',
            location: String(body.location || 'Remote').trim(),
            stipend: String(body.stipend || 'Competitive').trim(),
            duration: String(body.duration || '3 Months').trim(),
            deadline: String(body.deadline || '2027-01-31').trim(),
            skills,
            description: String(body.description || '').trim()
          };
          opportunities.unshift(newOpp);
          writeJson(OPPORTUNITIES_FILE, opportunities);
          return sendJson(res, 201, newOpp);
        }

        if (pathname.startsWith('/api/admin/opportunities/') && req.method === 'DELETE') {
          const oppId = pathname.split('/').pop();
          const opportunities = readJson(OPPORTUNITIES_FILE, []);
          const filtered = opportunities.filter((o) => o.id !== oppId);
          if (filtered.length === opportunities.length) {
            return sendJson(res, 404, { error: 'Opportunity not found.' });
          }
          writeJson(OPPORTUNITIES_FILE, filtered);
          return sendJson(res, 200, { deleted: true, id: oppId });
        }

        return sendJson(res, 404, { error: 'Admin endpoint not found.' });
      }

      // Student & Authenticated Routes
      if (pathname === '/api/opportunities' && req.method === 'GET') {
        const opportunities = readJson(OPPORTUNITIES_FILE, []);
        return sendJson(res, 200, opportunities);
      }

      if (pathname === '/api/match' && req.method === 'POST') {
        const body = await parseBody(req);
        const opportunities = readJson(OPPORTUNITIES_FILE, []);
        const skills = Array.isArray(body.skills) ? body.skills : [];
        const targetRole = body.targetRole || '';
        const ranked = computeOpportunityMatches(opportunities, skills, targetRole);
        return sendJson(res, 200, ranked);
      }

      if (pathname === '/api/ai/status' && req.method === 'GET') {
        return sendJson(res, 200, {
          configured: Boolean(GEMINI_API_KEY),
          provider: GEMINI_API_KEY ? `Google Gemini (${GEMINI_MODEL})` : 'Local Heuristic Engine'
        });
      }

      if (pathname === '/api/ai-coach' && req.method === 'POST') {
        const body = await parseBody(req);
        const question = String(body.question || '').trim();
        if (!question) {
          return sendJson(res, 400, { error: 'Please enter an interview question or career prompt.' });
        }
        const aiReply = await callGemini(
          `You are InternTrack AI, a concise career & interview coach for college students.\n` +
          `Give practical, structured feedback or a STAR-method sample answer in 4-6 bullet points.\n\nQuestion/Prompt: ${question}`
        );
        if (aiReply) {
          return sendJson(res, 200, { reply: aiReply, aiPowered: true, provider: `Google Gemini (${GEMINI_MODEL})` });
        }
        return sendJson(res, 200, {
          reply: 'STAR Framework Tip:\n• Situation: Briefly set the context (project/internship/team).\n• Task: State your exact responsibility.\n• Action: Highlight the tools, code, or decisions YOU made.\n• Result: Quantify the outcome (e.g., 30% faster load, 95% accuracy).\n\n(Add a free GEMINI_API_KEY in .env for live AI-generated answers.)',
          aiPowered: false,
          provider: 'Local Coach Engine'
        });
      }

      if (pathname === '/api/assistant' && req.method === 'POST') {
        const body = await parseBody(req);
        const message = String(body.message || '').trim();
        if (!message) {
          return sendJson(res, 400, { error: 'Please enter a message for the AI Assistant.' });
        }

        const applications = readJson(APPLICATIONS_FILE, []);
        const myApps = applications.filter((a) => a.userId === currentUser.id);
        const upcoming = myApps
          .filter((a) => a.deadline && a.status !== 'Rejected' && a.status !== 'Offer')
          .sort((a, b) => new Date(a.deadline) - new Date(b.deadline))[0];

        const contextSummary =
          `User: ${currentUser.name} (${currentUser.role}). ` +
          `Tracked applications: ${myApps.length}. ` +
          (upcoming ? `Next deadline: ${upcoming.role} at ${upcoming.company} on ${upcoming.deadline}.` : 'No upcoming deadlines.');

        const aiReply = await callGemini(
          `You are the built-in InternTrack AI Assistant helping a ${currentUser.role} navigate the InternTrack AI web app and prepare for internships/placements.\n` +
          `App features: Dashboard (deadlines & skill recommendations), AI Matcher, ATS Analyzer, Resume & CV Builder (PDF print + Send to ATS), Application Tracker (private per-user), Interview Prep (6 topics + MCQ quizzes), and Admin Panel (admin-only).\n` +
          `Live User Context: ${contextSummary}\n\n` +
          `User Question: ${message}\n` +
          `Reply concisely and helpfully in plain text.`
        );

        if (aiReply) {
          return sendJson(res, 200, { reply: aiReply, aiPowered: true });
        }

        const q = message.toLowerCase();
        let fallback = '';
        if (q.includes('deadline')) {
          fallback = upcoming
            ? `You currently have ${myApps.length} tracked application(s). Your earliest upcoming deadline is ${upcoming.role} at ${upcoming.company} on ${upcoming.deadline}. Check the Dashboard or Tracker tab for urgency badges.`
            : `You have ${myApps.length} tracked application(s) with no upcoming deadlines set. Add a deadline in the Tracker tab to see reminders.`;
        } else if (q.includes('ats') || q.includes('resume') || q.includes('cv')) {
          fallback = 'Go to "Resume & CV" to build your own Resume or detailed CV, then click "Send to ATS Analyzer" to score it out of 100 and see missing keywords. Use "Download PDF / Print" to save a clean copy.';
        } else if (q.includes('match') || q.includes('skill') || q.includes('job') || q.includes('internship')) {
          fallback = 'Open "AI Matcher", enter your skills (e.g. Python, React, SQL), and click "Run AI Match" to see 0–100% fit scores, missing skills, and 1-click "Apply & Track".';
        } else if (q.includes('quiz') || q.includes('interview')) {
          fallback = 'Open "Interview Prep" to pick from 6 topics (Full-Stack, AI/ML, DSA, DBMS/SQL, Cloud/DevOps, Behavioral) and switch between Interview Q&A and Practice Quiz (MCQ).';
        } else {
          fallback = `Hi ${currentUser.name}! I can help you with:\n• Tracking your ${myApps.length} private application(s) & deadlines\n• Building & scoring your Resume/CV (ATS Analyzer)\n• Matching your skills to internships (AI Matcher)\n• Practicing Interview Q&As & MCQ quizzes\n\nAsk me anything about these!`;
        }
        return sendJson(res, 200, { reply: fallback, aiPowered: false });
      }

      if (pathname === '/api/analyze-resume' && req.method === 'POST') {
        const body = await parseBody(req);
        if (!body.resumeText || !body.resumeText.trim()) {
          return sendJson(res, 400, { error: 'Please paste your resume text to analyze.' });
        }
        const opportunities = readJson(OPPORTUNITIES_FILE, []);
        const targetOpp = opportunities.find((o) => o.id === body.opportunityId) || null;
        const result = analyzeResume(body.resumeText, targetOpp);

        if (GEMINI_API_KEY) {
          const roleLabel = targetOpp ? `${targetOpp.title} at ${targetOpp.company}` : 'Tech Internship / Entry-Level Role';
          const geminiText = await callGemini(
            `Review this student resume for "${roleLabel}" (ATS score ${result.atsScore}/100).\n` +
            `Give 3 short, specific, actionable bullet points to improve it. No markdown headers.\n\nResume:\n${body.resumeText.slice(0, 3000)}`
          );
          if (geminiText) {
            const extraTips = geminiText
              .split('\n')
              .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
              .filter(Boolean)
              .slice(0, 4);
            if (extraTips.length > 0) {
              result.suggestions = extraTips;
              result.aiPowered = true;
              result.provider = `Google Gemini (${GEMINI_MODEL})`;
            }
          }
        }
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/interview-prep' && req.method === 'GET') {
        const track = urlObj.searchParams.get('track') || 'fullstack';
        const topic = INTERVIEW_BANK[track] || INTERVIEW_BANK.fullstack;
        return sendJson(res, 200, {
          track,
          label: topic.label,
          questions: topic.questions,
          quiz: topic.quiz
        });
      }

      // Strictly private per-user applications
      if (pathname === '/api/applications' && req.method === 'GET') {
        const applications = readJson(APPLICATIONS_FILE, []);
        const myApps = applications.filter((a) => a.userId === currentUser.id);
        return sendJson(res, 200, myApps);
      }

      if (pathname === '/api/applications' && req.method === 'POST') {
        const body = await parseBody(req);
        if (!body.company || !body.role) {
          return sendJson(res, 400, { error: 'Company and Role are required.' });
        }
        const applications = readJson(APPLICATIONS_FILE, []);
        const newApp = {
          id: `app-${Date.now()}`,
          userId: currentUser.id,
          company: String(body.company).trim(),
          role: String(body.role).trim(),
          type: body.type || 'Internship',
          status: body.status || 'Applied',
          deadline: body.deadline || '',
          matchScore: Number(body.matchScore) || 75,
          notes: body.notes ? String(body.notes).trim() : ''
        };
        applications.unshift(newApp);
        writeJson(APPLICATIONS_FILE, applications);
        return sendJson(res, 201, newApp);
      }

      if (pathname.startsWith('/api/applications/') && req.method === 'PUT') {
        const id = pathname.split('/').pop();
        const body = await parseBody(req);
        const applications = readJson(APPLICATIONS_FILE, []);
        const index = applications.findIndex((a) => a.id === id);
        if (index === -1) {
          return sendJson(res, 404, { error: 'Application not found.' });
        }
        if (applications[index].userId !== currentUser.id) {
          return sendJson(res, 403, { error: 'Forbidden: You can only modify your own applications.' });
        }
        applications[index] = {
          ...applications[index],
          status: body.status ?? applications[index].status,
          notes: body.notes ?? applications[index].notes
        };
        writeJson(APPLICATIONS_FILE, applications);
        return sendJson(res, 200, applications[index]);
      }

      if (pathname.startsWith('/api/applications/') && req.method === 'DELETE') {
        const id = pathname.split('/').pop();
        const applications = readJson(APPLICATIONS_FILE, []);
        const target = applications.find((a) => a.id === id);
        if (!target) {
          return sendJson(res, 404, { error: 'Application not found.' });
        }
        if (target.userId !== currentUser.id) {
          return sendJson(res, 403, { error: 'Forbidden: You can only delete your own applications.' });
        }
        const filtered = applications.filter((a) => a.id !== id);
        writeJson(APPLICATIONS_FILE, filtered);
        return sendJson(res, 200, { deleted: true, id });
      }

      return sendJson(res, 404, { error: 'API route not found.' });
    }

    // Static Frontend Files
    serveStaticFile(pathname, res);
  } catch (err) {
    sendJson(res, 500, { error: err.message || 'Internal Server Error' });
  }
};

if (require.main === module) {
  const server = http.createServer(requestHandler);
  server.listen(PORT, () => {
    console.log(`InternTrack AI is running at http://localhost:${PORT}`);
  });
}

module.exports = requestHandler;
