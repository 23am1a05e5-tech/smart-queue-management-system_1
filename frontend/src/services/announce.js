// Audio chime + Browser Web Speech API announcement helper (English, Telugu, Hindi)

const DIGIT_WORDS_EN = {
  "0": "zero", "1": "one", "2": "two", "3": "three", "4": "four",
  "5": "five", "6": "six", "7": "seven", "8": "eight", "9": "nine",
};

const DIGIT_WORDS_TE = {
  "0": "సున్నా", "1": "ఒకటి", "2": "రెండు", "3": "మూడు", "4": "నాలుగు",
  "5": "ఐదు", "6": "ఆరు", "7": "ఏడు", "8": "ఎనిమిది", "9": "తొమ్మిది",
};

const DIGIT_WORDS_HI = {
  "0": "शून्य", "1": "एक", "2": "दो", "3": "तीन", "4": "चार",
  "5": "पांच", "6": "छह", "7": "सात", "8": "आठ", "9": "नौ",
};

function spellToken(tokenNumber, lang) {
  const map = lang === "te" ? DIGIT_WORDS_TE : lang === "hi" ? DIGIT_WORDS_HI : DIGIT_WORDS_EN;
  return String(tokenNumber || "")
    .toUpperCase()
    .split("")
    .map((ch) => map[ch] || ch)
    .join(" ");
}

export function buildAnnouncementText(token, lang = "en") {
  const num = spellToken(token.token_number, lang);
  const isHospital = token.category === "HOSPITAL";
  const deptOrService = token.department_or_service || (isHospital ? "General" : "Customer Service");
  const doctor = token.doctor_name ? `${token.doctor_name} is ready to attend you.` : "";
  const counter = token.counter_label || "Counter 1";

  if (lang === "te") {
    if (isHospital) {
      return `దయచేసి గమనించండి. ఆసుపత్రి టోకెన్ ${num}. దయచేసి ${deptOrService} విభాగానికి రండి.`;
    }
    return `దయచేసి గమనించండి. బ్యాంక్ టోకెన్ ${num}. దయచేసి ${deptOrService} కోసం ${counter} వద్దకు రండి.`;
  }

  if (lang === "hi") {
    if (isHospital) {
      return `कृपया ध्यान दें। अस्पताल टोकन ${num}. कृपया ${deptOrService} विभाग में जाएं।`;
    }
    return `कृपया ध्यान दें। बैंक टोकन ${num}. कृपया ${deptOrService} के लिए ${counter} पर जाएं।`;
  }

  if (isHospital) {
    const roomInfo = token.room_number ? `, Room ${token.room_number}` : "";
    return `Attention please! Hospital token number ${num}. Please proceed to ${deptOrService} Department${roomInfo}. ${doctor}`.trim();
  }
  return `Attention please! Bank token number ${num}. Please proceed to ${counter} for ${deptOrService}.`;
}

let sharedAudioCtx = null;

export function playNotificationChime(volume = 0.8) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return Promise.resolve();
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === "suspended") {
      sharedAudioCtx.resume().catch(() => {});
    }
    const now = sharedAudioCtx.currentTime;
    const peak = Math.max(0.05, Math.min(0.45, volume * 0.35));
    const notes = [
      { freq: 659.25, start: 0, dur: 0.22 },
      { freq: 880, start: 0.22, dur: 0.36 },
    ];
    notes.forEach(({ freq, start, dur }) => {
      const osc = sharedAudioCtx.createOscillator();
      const gain = sharedAudioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.001, now + start);
      gain.gain.exponentialRampToValueAtTime(peak, now + start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
      osc.connect(gain);
      gain.connect(sharedAudioCtx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
    });
    return new Promise((resolve) => setTimeout(resolve, 650));
  } catch {
    return Promise.resolve();
  }
}

export function buildStatusAnnouncementText(token, kind, lang = "en") {
  const num = spellToken(token.token_number, lang);
  const statusKind = String(kind || token.status || "").toUpperCase();
  if (statusKind === "SERVING") {
    if (lang === "te") return `టోకెన్ ${num} కు ఇప్పుడు సేవ జరుగుతోంది.`;
    if (lang === "hi") return `टोकन ${num} की सेवा अब जारी है।`;
    return `Token number ${num} is now being served.`;
  }
  if (statusKind === "COMPLETED") {
    if (lang === "te") return `టోకెన్ ${num} సేవ పూర్తయింది.`;
    if (lang === "hi") return `टोकन ${num} की सेवा पूरी हो गई है।`;
    return `Service for token number ${num} has been completed.`;
  }
  if (statusKind === "CANCELLED") {
    if (lang === "te") return `టోకెన్ ${num} రద్దు చేయబడింది.`;
    if (lang === "hi") return `टोकन ${num} रद्द कर दिया गया है।`;
    return `Token number ${num} has been cancelled.`;
  }
  return buildAnnouncementText(token, lang);
}

export async function announceStatusChange(token, kind, lang = "en", volume = 1.0) {
  if (!token?.token_number) return;
  const text = buildStatusAnnouncementText(token, kind, lang);
  await playNotificationChime(volume);
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices() || [];
    const targetLang = lang === "te" ? "te-IN" : lang === "hi" ? "hi-IN" : "en-IN";
    utter.lang = targetLang;
    const matched =
      voices.find((v) => v.lang?.toLowerCase() === targetLang.toLowerCase()) ||
      voices.find((v) => v.lang?.toLowerCase().startsWith(lang));
    if (matched) utter.voice = matched;
    utter.volume = Math.max(0, Math.min(1, Number(volume)));
    utter.rate = 0.92;
    utter.pitch = 1.0;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech errors
  }
}

export async function announceToken(token, lang = "en", volume = 1.0) {
  if (!token?.token_number) return;
  await playNotificationChime(volume);
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(buildAnnouncementText(token, lang));
    const voices = window.speechSynthesis.getVoices() || [];
    const targetLang = lang === "te" ? "te-IN" : lang === "hi" ? "hi-IN" : "en-IN";
    utter.lang = targetLang;

    const matched =
      voices.find((v) => v.lang?.toLowerCase() === targetLang.toLowerCase()) ||
      voices.find((v) => v.lang?.toLowerCase().startsWith(lang));
    if (matched) utter.voice = matched;

    utter.volume = Math.max(0, Math.min(1, Number(volume)));
    utter.rate = 0.92;
    utter.pitch = 1.0;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech errors
  }
}

export function unlockAudio() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
      if (sharedAudioCtx.state === "suspended") {
        sharedAudioCtx.resume().catch(() => {});
      }
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.getVoices();
    }
  } catch {
    // ignore
  }
}

export const SCHEDULE_MESSAGES = {
  LUNCH_BREAK: {
    en: "Attention please! It is lunch break time. Our services will resume at 1:30 PM. Thank you for your patience.",
    te: "దయచేసి గమనించండి! ఇది భోజన విరామ సమయం. మా సేవలు మధ్యాహ్నం 1 గంట 30 నిమిషాలకు తిరిగి ప్రారంభమవుతాయి. మీ ఓపికకు ధన్యవాదాలు.",
    hi: "कृपया ध्यान दें! यह लंच ब्रेक का समय है। हमारी सेवाएं दोपहर 1:30 बजे फिर से शुरू होंगी। आपके धैर्य के लिए धन्यवाद।",
  },
  RESUME: {
    en: "Lunch break is over. Our services have resumed. Token calling will continue shortly.",
    te: "భోజన విరామం ముగిసింది. మా సేవలు తిరిగి ప్రారంభమయ్యాయి. టోకెన్ కాల్లింగ్ త్వరలో కొనసాగుతుంది.",
    hi: "लंच ब्रेक समाप्त हो गया है। हमारी सेवाएं फिर से शुरू हो गई हैं। टोकन कॉलिंग जल्द ही जारी रहेगी।",
  },
  DINNER_BREAK: {
    en: "Attention Please! Attention Please! Dear Patients and Staff, Night Dinner Time has started. Dinner time is from 7:30 PM to 8:30 PM. Please wait patiently and follow the queue. Thank you.",
    te: "దయచేసి గమనించండి! ప్రియమైన రోగులు మరియు సిబ్బంది, రాత్రి భోజన సమయం ప్రారంభమైంది. భోజన సమయం రాత్రి 7:30 నుండి 8:30 వరకు. దయచేసి ఓపికగా వేచి ఉండండి.",
    hi: "कृपया ध्यान दें! रात्रि भोजन का समय शुरू हो गया है। समय शाम 7:30 से रात 8:30 बजे तक है। कृपया धैर्यपूर्वक प्रतीक्षा करें। धन्यवाद।",
  },
  HOSPITAL_LUNCH: {
    en: "Attention please, the hospital outpatient department is on lunch break from 12:30 PM to 1:30 PM.",
    te: "దయచేసి గమనించండి, ఆసుపత్రి అవుట్‌పేషెంట్ విభాగం మధ్యాహ్నం 12:30 నుండి 1:30 వరకు భోజన విరామంలో ఉంది.",
    hi: "कृपया ध्यान दें, अस्पताल का ओपीडी विभाग दोपहर 12:30 से 1:30 बजे तक लंच ब्रेक पर है।",
  },
  BANK_LUNCH: {
    en: "Attention please, the bank is on lunch break from 12:30 PM to 1:30 PM. Thank you for your patience.",
    te: "దయచేసి గమనించండి, బ్యాంక్ మధ్యాహ్నం 12:30 నుండి 1:30 వరకు భోజన విరామంలో ఉంది. మీ ఓపికకు ధన్యవాదాలు.",
    hi: "कृपया ध्यान दें, बैंक दोपहर 12:30 से 1:30 बजे तक लंच ब्रेक पर है। आपके धैर्य के लिए धन्यवाद।",
  },
  BANK_CLOSED: {
    en: "Attention please, the bank is now closed for the day. Thank you for visiting.",
    te: "దయచేసి గమనించండి, ఈరోజుకు బ్యాంక్ మూసివేయబడింది. సందర్శించినందుకు ధన్యవాదాలు.",
    hi: "कृपया ध्यान दें, आज के लिए बैंक अब बंद हो गया है। आने के लिए धन्यवाद।",
  },
  SERVICE_CLOSED: {
    en: "Attention please, the hospital outpatient department is now closed for the day.",
    te: "దయచేసి గమనించండి, ఈరోజుకు ఆసుపత్రి అవుట్‌పేషెంట్ విభాగం మూసివేయబడింది.",
    hi: "कृपया ध्यान दें, आज के लिए अस्पताल का ओपीडी विभाग बंद हो गया है।",
  },
};

export async function announceSchedule(kind, lang = "en", volume = 1.0) {
  const entry = SCHEDULE_MESSAGES[kind];
  if (!entry) return;
  const text = entry[lang] || entry.en;
  await playNotificationChime(volume);
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices() || [];
    const targetLang = lang === "te" ? "te-IN" : lang === "hi" ? "hi-IN" : "en-IN";
    utter.lang = targetLang;
    const matched =
      voices.find((v) => v.lang?.toLowerCase() === targetLang.toLowerCase()) ||
      voices.find((v) => v.lang?.toLowerCase().startsWith(lang));
    if (matched) utter.voice = matched;
    utter.volume = Math.max(0, Math.min(1, Number(volume)));
    utter.rate = 0.92;
    utter.pitch = 1.0;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech errors
  }
}
