/**
 * Browser SpeechSynthesis helper for public lobby queue displays.
 * Formats token and counter identifiers for clear spoken announcements.
 */

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function formatSpokenCode(code: string): string {
  // Replace hyphens with spaces so "GEN-102" or "DESK-01" is spoken cleanly without "minus"
  return code.replace(/-/g, ' ').trim();
}

export function buildAnnouncementText(
  tokenNumber: string,
  counterCode: string,
  isRecall = false
): string {
  const spokenToken = formatSpokenCode(tokenNumber);
  const spokenCounter = formatSpokenCode(counterCode || 'Service Desk');
  if (isRecall) {
    return `Attention please. Recall for Token ${spokenToken}, please proceed to Counter ${spokenCounter}.`;
  }
  return `Token ${spokenToken}, please proceed to Counter ${spokenCounter}.`;
}

export function speakTokenAnnouncement(
  tokenNumber: string,
  counterCode: string,
  isRecall = false
): boolean {
  if (!isSpeechSupported()) return false;

  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const text = buildAnnouncementText(tokenNumber, counterCode, isRecall);
    const utterance = new SpeechSynthesisUtterance(text);

    const voices = synth.getVoices();
    const preferredVoice =
      voices.find((v) => v.lang.toLowerCase().startsWith('en-in')) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('en-gb')) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('en-us')) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('en'));

    if (preferredVoice) {
      utterance.voice = preferredVoice;
    }

    utterance.rate = 0.94;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function stopSpeechAnnouncements(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore cleanup failures
  }
}
