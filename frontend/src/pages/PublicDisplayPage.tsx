import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { PublicDisplayBoard } from '../components/queue/PublicDisplayBoard';
import { useSmartQ } from '../context/SmartQContext';
import {
  isSpeechSupported,
  speakTokenAnnouncement,
  stopSpeechAnnouncements,
} from '../utils/speechAnnouncer';

export const PublicDisplayPage: React.FC = () => {
  const {
    venues,
    activeVenue,
    setActiveVenueId,
    counters,
    tokens,
    iotNodes,
    latestAnnouncement,
    wsConnected,
    settings,
    isTvFullScreen,
    setIsTvFullScreen,
    setActiveTab,
    notify,
  } = useSmartQ();

  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(settings.audioAnnouncementsEnabled);
  const lastSpokenIdRef = useRef<string | null>(null);
  const speechAvailable = isSpeechSupported();

  // Keep native browser fullscreen state synchronized if user presses Escape
  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        // Keep ?mode=tv edge-to-edge even if browser exits OS fullscreen
        const params = new URLSearchParams(window.location.search);
        if (params.get('mode') !== 'tv') {
          setIsTvFullScreen(false);
        }
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, [setIsTvFullScreen]);

  // Speak token call / recall automatically via SpeechSynthesis API when WebSocket fires
  useEffect(() => {
    if (!voiceEnabled || !latestAnnouncement) return;
    if (lastSpokenIdRef.current === latestAnnouncement.id) return;

    lastSpokenIdRef.current = latestAnnouncement.id;
    speakTokenAnnouncement(
      latestAnnouncement.tokenNumber,
      latestAnnouncement.counterCode,
      latestAnnouncement.eventType === 'recalled'
    );
  }, [latestAnnouncement, voiceEnabled]);

  useEffect(() => {
    return () => {
      stopSpeechAnnouncements();
    };
  }, []);

  const enterFullScreen = async () => {
    setIsTvFullScreen(true);
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Edge-to-edge TV mode still activates cleanly even if OS fullscreen is restricted
    }
  };

  const exitFullScreen = async () => {
    setIsTvFullScreen(false);
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore exit errors
    }
  };

  const handleTestVoice = () => {
    if (!speechAvailable) {
      notify(
        'SpeechSynthesis unavailable',
        'This browser does not expose the SpeechSynthesis API.',
        'warning'
      );
      return;
    }
    const activeSample = tokens.find((t) => t.status === 'Called' || t.status === 'Serving');
    const tokNum = activeSample?.tokenNumber ?? 'A102';
    const counterNum = activeSample?.counterCode ?? '2';
    const ok = speakTokenAnnouncement(tokNum, counterNum, false);
    if (ok) {
      notify(
        'Voice Announcement Played',
        `Token ${tokNum}, please proceed to Counter ${counterNum}.`,
        'info'
      );
    }
  };

  const openDedicatedTvTab = () => {
    const url = `${window.location.origin}/?mode=tv`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  if (isTvFullScreen) {
    return (
      <div className="relative min-h-screen w-full">
        <PublicDisplayBoard
          venue={activeVenue}
          counters={counters}
          allTokens={tokens}
          nodes={iotNodes}
          announcement={latestAnnouncement}
          wsConnected={wsConnected}
          isFullScreen
          voiceEnabled={voiceEnabled}
        />

        {/* Subtle Floating TV Operator Pill */}
        <div className="fixed bottom-4 right-4 z-40 flex flex-wrap items-center gap-2 rounded-2xl border border-white/15 bg-navy-950/90 px-3 py-2 text-xs text-white shadow-2xl backdrop-blur-md opacity-80 transition hover:opacity-100">
          <select
            value={activeVenue.id}
            onChange={(e) => setActiveVenueId(e.target.value)}
            aria-label="Select TV Venue"
            className="rounded-lg border border-white/15 bg-white/10 px-2 py-1 text-xs font-semibold text-white outline-none"
          >
            {venues.map((v) => (
              <option key={v.id} value={v.id} className="text-navy-900">
                {v.shortName}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setVoiceEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold transition ${
              voiceEnabled
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30'
                : 'bg-white/10 text-slate-300'
            }`}
          >
            {voiceEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            {voiceEnabled ? 'Voice ON' : 'Muted'}
          </button>

          <button
            type="button"
            onClick={handleTestVoice}
            className="rounded-lg bg-white/10 px-2.5 py-1 font-semibold text-sky-200 hover:bg-white/20"
          >
            Test Voice
          </button>

          <button
            type="button"
            onClick={() => {
              void exitFullScreen();
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-2.5 py-1 font-bold text-navy-950 hover:bg-sky-400"
          >
            <Minimize2 className="h-3.5 w-3.5" />
            Exit Full Screen
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fade-in-up">
      {/* Control Toolbar above embedded Lobby Display */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3 shadow-card">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Dashboard
          </button>
          <span className="text-xs font-medium text-slate-500">
            TV Monitor Signage • Auto-updates via WebSockets
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setVoiceEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              voiceEnabled
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-slate-200 bg-slate-100 text-slate-600'
            }`}
          >
            {voiceEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            {voiceEnabled ? 'Audio Announcements: ON' : 'Audio Announcements: OFF'}
          </button>

          <button
            type="button"
            onClick={handleTestVoice}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Test Voice
          </button>

          <button
            type="button"
            onClick={openDedicatedTvTab}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            title="Open standalone TV signage URL (?mode=tv) in a new window"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open TV Window
          </button>

          <button
            type="button"
            onClick={() => {
              void enterFullScreen();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-navy-800"
          >
            <Maximize2 className="h-3.5 w-3.5 text-sky-300" />
            Full-Screen Mode
          </button>
        </div>
      </div>

      <PublicDisplayBoard
        venue={activeVenue}
        counters={counters}
        allTokens={tokens}
        nodes={iotNodes}
        announcement={latestAnnouncement}
        wsConnected={wsConnected}
        voiceEnabled={voiceEnabled}
      />
    </div>
  );
};
