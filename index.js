// === PDF text extraction using pdf.js ===
async function extractTextFromPDF(file) {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;

  let textContent = "";
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const text = await page.getTextContent();
    const pageText = text.items.map((item) => item.str).join(" ");
    textContent += " " + pageText;
  }
  return textContent;
}

const STOPWORDS = new Set([
  "the", "and", "for", "with", "you", "your", "are", "from", "that", "this", "will",
  "our", "has", "have", "had", "into", "their", "them", "its", "can", "also", "who",
  "job", "role", "team", "years", "year", "using", "use", "required", "preferred", "all"
]);

const PRIORITY_KEYWORDS = [
  "python", "sql", "aws", "azure", "gcp", "docker", "kubernetes", "react", "node",
  "machine learning", "deep learning", "nlp", "project management", "agile", "tableau",
  "power bi", "communication", "leadership", "stakeholder", "data analysis"
];

let latestAnalysis = null;

// === Text + keyword helpers ===
function cleanText(str) {
  str = str.toLowerCase();
  str = str.replace(/[^a-z0-9+#+]/g, " ");
  str = str.replace(/\s+/g, " ").trim();
  return str;
}

function extractKeywordsFromJD(jdClean) {
  const multiPhrases = [
    "machine learning",
    "deep learning",
    "data analysis",
    "project management",
    "natural language processing",
    "sql server",
    "visual studio",
    "power bi",
    "computer vision",
    "product management",
    "cross functional",
    "stakeholder management"
  ];

  let jdLower = jdClean.toLowerCase();
  const foundPhrases = new Set();

  multiPhrases.forEach((phrase) => {
    if (jdLower.includes(phrase)) {
      foundPhrases.add(phrase);
    }
  });

  foundPhrases.forEach((phrase) => {
    jdLower = jdLower.replaceAll(phrase, " ");
  });

  const tokens = jdLower
    .split(" ")
    .filter((token) => token.length > 2 && !STOPWORDS.has(token));

  const tokenCounts = new Map();
  tokens.forEach((token) => {
    tokenCounts.set(token, (tokenCounts.get(token) || 0) + 1);
  });

  const rankedTokens = Array.from(tokenCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 80)
    .map(([token]) => token);

  foundPhrases.forEach((phrase) => rankedTokens.push(phrase));

  return Array.from(new Set(rankedTokens)).sort();
}

function findPresentAndMissing(resumeText, jdKeywords) {
  const present = new Set();
  const missing = new Set();
  const resumeLower = resumeText.toLowerCase();

  jdKeywords.forEach((kw) => {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp("\\b" + escaped + "\\b", "i");
    if (pattern.test(resumeLower)) {
      present.add(kw);
    } else {
      missing.add(kw);
    }
  });

  return { present, missing };
}

function getPriorityMissing(missing) {
  const missingArray = Array.from(missing);
  const prioritized = missingArray.filter((kw) =>
    PRIORITY_KEYWORDS.some((priority) => kw.includes(priority) || priority.includes(kw))
  );
  return prioritized.slice(0, 10);
}

function classifyReadiness(score, missingCount) {
  if (score >= 75 && missingCount <= 10) return "Strong";
  if (score >= 55 && missingCount <= 20) return "Good";
  return "Needs work";
}

function generateAIBullet(originalBullet, missingKeywords, seniority) {
  if (!originalBullet.trim()) {
    return "Please add a bullet point first so AI can improve it.";
  }

  if (!missingKeywords.length) {
    return "Great coverage already. Refine with measurable impact, scope, and outcomes.";
  }

  const selectedKeywords = missingKeywords.slice(0, 3);
  const emphasis =
    seniority === "junior"
      ? "highlight tools and hands-on execution"
      : seniority === "senior"
        ? "show leadership, ownership, and business impact"
        : "balance technical execution with business outcomes";

  return `Enhanced bullet: ${originalBullet.trim()} by leveraging ${selectedKeywords.join(", ")} to drive measurable improvements. Keep this rewrite concise and ${emphasis}.`;
}

// === UI helpers ===
function setScore(score) {
  const bar = document.getElementById("scoreBarInner");
  bar.style.width = Math.max(0, Math.min(100, score)) + "%";
}

function setList(elementId, items) {
  const el = document.getElementById(elementId);
  const listItems = Array.isArray(items) ? items : Array.from(items);

  if (!listItems.length) {
    el.textContent = "(none)";
    return;
  }
  el.textContent = listItems.sort().join(", ");
}

function buildTips(score, missingCount, seniority, priorityMissingCount) {
  const tips = [];
  if (score < 40) {
    tips.push("Your match score is low. Re‑read the job description and add skills you actually have.");
  } else if (score < 70) {
    tips.push("Your match score is decent. Try to naturally include a few more missing keywords.");
  } else {
    tips.push("Your match score is strong. Focus on clarity and achievements.");
  }

  if (priorityMissingCount > 0) {
    tips.push("Prioritize high-impact gaps first (cloud, data, leadership, and core stack keywords). ");
  }

  if (missingCount > 0) {
    tips.push("Pick 3–5 missing keywords that genuinely describe you and add them to your bullet points.");
  }

  if (seniority === "junior") {
    tips.push("For junior roles, highlight projects and coursework that use these technologies.");
  } else if (seniority === "senior") {
    tips.push("For senior roles, emphasize leadership, ownership, and impact, not just tools.");
  }

  tips.push("Use numbers in every major bullet (%, $, time saved, or users impacted).");
  return tips;
}

function renderTips(tips) {
  const list = document.getElementById("tipsList");
  list.innerHTML = "";
  tips.forEach((tip) => {
    const li = document.createElement("li");
    li.textContent = tip;
    list.appendChild(li);
  });
}

// === Main click handler ===
document.getElementById("analyzeBtn").addEventListener("click", async () => {
  const fileInput = document.getElementById("resumeFile");
  const jdTextArea = document.getElementById("jobDesc");
  const seniority = document.getElementById("seniority").value;

  if (!fileInput.files[0]) {
    alert("Please upload a resume PDF first.");
    return;
  }
  if (!jdTextArea.value.trim()) {
    alert("Please paste a job description.");
    return;
  }

  document.getElementById("summary").textContent = "Analyzing résumé and job description…";
  setScore(0);
  document.getElementById("present").textContent = "";
  document.getElementById("missing").textContent = "";
  document.getElementById("priorityMissing").textContent = "";
  renderTips([]);

  try {
    const resumeRaw = await extractTextFromPDF(fileInput.files[0]);
    const jdRaw = jdTextArea.value;

    const resumeClean = cleanText(resumeRaw);
    const jdClean = cleanText(jdRaw);

    const jdKeywords = extractKeywordsFromJD(jdClean);
    const { present, missing } = findPresentAndMissing(resumeClean, jdKeywords);

    const total = jdKeywords.length || 1;
    const score = Math.round((present.size * 10000) / total) / 100;
    const priorityMissing = getPriorityMissing(missing);
    const readiness = classifyReadiness(score, missing.size);

    latestAnalysis = { missing: Array.from(missing), priorityMissing, seniority };

    document.getElementById("summary").textContent =
      `Match score: ${score}% · JD keywords: ${jdKeywords.length} · Present: ${present.size} · Missing: ${missing.size}`;

    document.getElementById("keywordRecall").textContent = `${score}%`;
    document.getElementById("atsReadiness").textContent = readiness;
    document.getElementById("priorityGapCount").textContent = String(priorityMissing.length);

    setScore(score);
    setList("present", present);
    setList("missing", missing);
    setList("priorityMissing", priorityMissing);

    const tips = buildTips(score, missing.size, seniority, priorityMissing.length);
    renderTips(tips);
  } catch (err) {
    console.error(err);
    document.getElementById("summary").textContent =
      "Error reading PDF. Open the console to see details.";
  }
});

document.getElementById("rewriteBulletBtn").addEventListener("click", () => {
  const bulletInput = document.getElementById("bulletInput").value;
  const output = document.getElementById("aiSuggestion");

  if (!latestAnalysis) {
    output.textContent = "Analyze your resume first so AI can use your keyword gaps.";
    return;
  }

  const suggestion = generateAIBullet(
    bulletInput,
    latestAnalysis.priorityMissing.length ? latestAnalysis.priorityMissing : latestAnalysis.missing,
    latestAnalysis.seniority
  );

  output.textContent = suggestion;
});

document.getElementById("copySuggestionBtn").addEventListener("click", async () => {
  const output = document.getElementById("aiSuggestion").textContent;
  if (!output || output.startsWith("Run analysis") || output.startsWith("Analyze your resume")) {
    return;
  }

  try {
    await navigator.clipboard.writeText(output);
    const button = document.getElementById("copySuggestionBtn");
    const original = button.textContent;
    button.textContent = "Copied";
    setTimeout(() => {
      button.textContent = original;
    }, 1200);
  } catch (err) {
    console.error("Clipboard unavailable", err);
  }
});
