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
  const name = token.customer_name ? `${token.customer_name}. ` : "";
  const isHospital = token.category === "HOSPITAL";
  const deptOrService = token.department_or_service || (isHospital ? "General" : "Customer Service");
  const doctor = token.doctor_name ? `${token.doctor_name} is ready to attend you.` : "";
  const counter = token.counter_label || "Counter 1";

  if (lang === "te") {
    if (isHospital) {
      return `దయచేసి గమనించండి. ఆసుపత్రి టోకెన్ ${num}. ${name}దయచేసి ${deptOrService} విభాగానికి రండి.`;
    }
    return `దయచేసి గమనించండి. బ్యాంక్ టోకెన్ ${num}. దయచేసి ${deptOrService} కోసం ${counter} వద్దకు రండి.`;
  }

  if (lang === "hi") {
    if (isHospital) {
      return `कृपया ध्यान दें। अस्पताल टोकन ${num}. ${name}कृपया ${deptOrService} विभाग में जाएं।`;
    }
    return `कृपया ध्यान दें। बैंक टोकन ${num}. कृपया ${deptOrService} के लिए ${counter} पर जाएं।`;
  }

  if (isHospital) {
    return `Attention please. Hospital token ${num}. ${name}Please proceed to ${deptOrService} Department. ${doctor}`.trim();
  }
  return `Attention please. Bank token ${num}. Please proceed to ${counter} for ${deptOrService}.`;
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
