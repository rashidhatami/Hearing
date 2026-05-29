const soundField = document.querySelector("#soundField");
const userIdInput = document.querySelector("#userId");
const undoButton = document.querySelector("#undoButton");
const fullscreenButton = document.querySelector("#fullscreenButton");
const themeToggle = document.querySelector("#themeToggle");
const languageToggle = document.querySelector("#languageToggle");
const statusMessage = document.querySelector("#statusMessage");

let feedbackTimer = null;
const THEME_KEY = "soundFieldTheme";
const LANGUAGE_KEY = "language";
let currentLanguage = "en";

const translations = {
  en: {
    you: "You",
    front: "Front",
    right: "Right",
    back: "Back",
    left: "Left",
    fullscreen: "Fullscreen",
    undo: "Undo Last Response",
    userId: "User ID",
    saved: "Response saved",
    userIdRequired: "Please enter User ID first",
    noResponseToUndo: "No response to undo",
    lastResponseRemoved: "Last response removed",
    couldNotConnect: "Could not connect to server",
    fullscreenUnavailable: "Fullscreen is not available in this browser",
    responseControls: "Response controls",
    soundField: "Sound-field response area",
    soundFieldTap: "Tap inside the circular field to save a perceived direction",
    language: "Language",
    switchToSwedish: "Switch to Swedish",
    switchToEnglish: "Switch to English",
    switchToDark: "Switch to dark mode",
    switchToLight: "Switch to light mode",
  },
  sv: {
    you: "Du",
    front: "Fram",
    right: "Höger",
    back: "Bak",
    left: "Vänster",
    fullscreen: "Helskärm",
    undo: "Ångra senaste svar",
    userId: "Användar-ID",
    saved: "Svar sparat",
    userIdRequired: "Ange användar-ID först",
    noResponseToUndo: "Inget svar att ångra",
    lastResponseRemoved: "Senaste svaret har tagits bort",
    couldNotConnect: "Kunde inte ansluta till servern",
    fullscreenUnavailable: "Helskärm är inte tillgängligt i denna webbläsare",
    responseControls: "Svarskontroller",
    soundField: "Ljudfältsområde",
    soundFieldTap: "Tryck i cirkeln för att spara upplevd riktning",
    language: "Språk",
    switchToSwedish: "Byt till svenska",
    switchToEnglish: "Byt till engelska",
    switchToDark: "Växla till mörkt läge",
    switchToLight: "Växla till ljust läge",
  },
};

function t(key) {
  return translations[currentLanguage][key] || translations.en[key] || key;
}

function applyTheme(theme) {
  const nextTheme = theme === "dark" ? "dark" : "light";
  document.body.dataset.theme = nextTheme;
  updateThemeLabel();
}

function loadTheme() {
  applyTheme(localStorage.getItem(THEME_KEY) || "light");
}

function toggleTheme() {
  const nextTheme = document.body.dataset.theme === "dark" ? "light" : "dark";
  localStorage.setItem(THEME_KEY, nextTheme);
  applyTheme(nextTheme);
}

function updateThemeLabel() {
  themeToggle.setAttribute(
    "aria-label",
    document.body.dataset.theme === "dark" ? t("switchToLight") : t("switchToDark"),
  );
}

function applyLanguage(language) {
  currentLanguage = language === "sv" ? "sv" : "en";
  localStorage.setItem(LANGUAGE_KEY, currentLanguage);

  document.documentElement.lang = currentLanguage;
  document.querySelectorAll("[data-i18n]").forEach((element) => {
    element.textContent = t(element.dataset.i18n);
  });

  userIdInput.placeholder = t("userId");
  userIdInput.setAttribute("aria-label", t("userId"));
  fullscreenButton.setAttribute("aria-label", t("fullscreen"));
  undoButton.setAttribute("aria-label", t("undo"));
  languageToggle.textContent = currentLanguage === "en" ? "SV" : "EN";
  languageToggle.setAttribute(
    "aria-label",
    currentLanguage === "en" ? t("switchToSwedish") : t("switchToEnglish"),
  );
  document.querySelector(".control-panel").setAttribute("aria-label", t("responseControls"));
  document.querySelector(".sound-stage").setAttribute("aria-label", t("soundField"));
  soundField.setAttribute("aria-label", t("soundFieldTap"));

  updateThemeLabel();

  if (statusMessage.dataset.statusKey) {
    setStatus(statusMessage.dataset.statusKey, statusMessage.dataset.statusTone || "muted");
  }
}

function loadLanguage() {
  applyLanguage(localStorage.getItem(LANGUAGE_KEY) || "sv");
}

function setStatus(messageKey, tone = "muted") {
  statusMessage.dataset.statusKey = messageKey;
  statusMessage.dataset.statusTone = tone;
  statusMessage.textContent = messageKey ? t(messageKey) : "";
  statusMessage.classList.toggle("warning", tone === "warning");
  statusMessage.classList.toggle("muted", tone === "muted");
}

function getUserId() {
  return userIdInput.value.trim();
}

function showUserIdWarning() {
  userIdInput.classList.add("needs-value");
  setStatus("userIdRequired", "warning");
}

function getAngleFromPointer(event) {
  const rect = soundField.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const dx = event.clientX - centerX;
  const dy = centerY - event.clientY;
  const distance = Math.sqrt(dx * dx + dy * dy);
  const radius = rect.width / 2;

  if (distance > radius) {
    return null;
  }

  let angle = (Math.atan2(dx, dy) * 180) / Math.PI;
  angle = (angle + 360) % 360;

  return angle;
}

function showTapConfirmation(event) {
  const rect = soundField.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * 100;
  const y = ((event.clientY - rect.top) / rect.height) * 100;

  soundField.style.setProperty("--tap-x", `${x}%`);
  soundField.style.setProperty("--tap-y", `${y}%`);
  soundField.classList.remove("confirming");
  window.requestAnimationFrame(() => soundField.classList.add("confirming"));

  if (feedbackTimer) {
    window.clearTimeout(feedbackTimer);
  }

  feedbackTimer = window.setTimeout(() => {
    soundField.classList.remove("confirming");
    feedbackTimer = null;
  }, 700);
}

async function saveResponse(angle, event) {
  const userId = getUserId();

  if (!userId) {
    showUserIdWarning();
    return;
  }

  try {
    const response = await fetch("/save_response", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        user_id: userId,
        angle_deg: angle,
      }),
    });

    const result = await response.json();

    if (!response.ok || !result.ok) {
      setStatus(result.message === "User ID is required" ? "userIdRequired" : "couldNotConnect", "warning");
      return;
    }

    showTapConfirmation(event);
    setStatus("saved", "success");
  } catch (error) {
    setStatus("couldNotConnect", "warning");
  }
}

function handleFieldTap(event) {
  const angle = getAngleFromPointer(event);

  if (angle === null) {
    return;
  }

  saveResponse(angle, event);
}

async function undoLastResponse() {
  try {
    const response = await fetch("/undo", {
      method: "POST",
    });
    const result = await response.json();

    if (!response.ok || !result.ok) {
      setStatus("noResponseToUndo", "warning");
      return;
    }

    setStatus("lastResponseRemoved", "warning");
  } catch (error) {
    setStatus("couldNotConnect", "warning");
  }
}

async function toggleFullscreen() {
  if (!document.fullscreenElement) {
    await document.documentElement.requestFullscreen();
  } else {
    await document.exitFullscreen();
  }
}

soundField.addEventListener("click", handleFieldTap);
themeToggle.addEventListener("click", toggleTheme);
languageToggle.addEventListener("click", () => {
  applyLanguage(currentLanguage === "en" ? "sv" : "en");
});
userIdInput.addEventListener("input", () => {
  if (getUserId()) {
    userIdInput.classList.remove("needs-value");
    if (statusMessage.dataset.statusKey === "userIdRequired") {
      setStatus("", "muted");
    }
  }
});
undoButton.addEventListener("click", undoLastResponse);
fullscreenButton.addEventListener("click", () => {
  toggleFullscreen().catch(() => {
    setStatus("fullscreenUnavailable", "warning");
  });
});

loadTheme();
loadLanguage();
