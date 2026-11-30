import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Hash,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  Phone,
  PhoneCall,
  PhoneOff,
  Send,
  Users,
  Video,
  VideoOff,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTeamCall } from '../context/TeamCallContext';
import { useToast } from '../context/ToastContext';
import api, { extractErrorMessage } from '../services/api';
import Avatar from '../components/common/Avatar';
import EmptyState from '../components/common/EmptyState';
import { formatDateTime } from '../utils/format';

function VideoTile({ stream, name, avatarUrl, muted = false, audioOn = true, videoOn = true, isSelf = false }) {
  const videoRef = useRef(null);
  const hasVideoTracks = Boolean(stream && stream.getVideoTracks().some((t) => t.enabled));
  const showVideo = Boolean(stream && hasVideoTracks && videoOn);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !stream) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.play().catch(() => {});
  }, [stream, showVideo]);

  return (
    <div className="relative flex flex-col items-center justify-center rounded-2xl border border-[#2D3158] bg-[#15162B] overflow-hidden min-h-[190px] aspect-video">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        className={showVideo ? `h-full w-full object-cover ${isSelf ? '-scale-x-100' : ''}` : 'hidden'}
      />

      {!showVideo && (
        <div className="flex flex-col items-center gap-2 p-4">
          <Avatar name={name} src={avatarUrl} size="xl" />
          <span className="text-xs font-semibold text-white">{name}</span>
        </div>
      )}

      <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between">
        <span className="rounded-lg bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
          {isSelf ? `${name} (You)` : name}
        </span>
        <span className="rounded-lg bg-black/55 p-1.5 text-white backdrop-blur-sm">
          {audioOn ? <Mic className="h-3.5 w-3.5 text-[#22C55E]" /> : <MicOff className="h-3.5 w-3.5 text-[#EF4444]" />}
        </span>
      </div>
    </div>
  );
}

export default function TeamChatPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const {
    teams,
    wsStatusByTeam,
    onlineByTeam,
    callParticipantsByTeam,
    activeCall,
    localStream,
    remoteStreams,
    audioEnabled,
    videoEnabled,
    screenSharing,
    callSeconds,
    formatDuration,
    sendWs,
    startOrJoinCall,
    leaveCall,
    toggleMute,
    toggleCamera,
    toggleScreenShare,
    subscribeMessages,
    subscribeTyping,
  } = useTeamCall();

  const [selectedTeamId, setSelectedTeamId] = useState(searchParams.get('teamId') || '');
  const [dmUserId, setDmUserId] = useState(searchParams.get('dm') || null);
  const [messages, setMessages] = useState([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [typingUser, setTypingUser] = useState(null);

  const bottomRef = useRef(null);
  const typingTimerRef = useRef(null);

  useEffect(() => {
    if (!selectedTeamId && teams.length > 0) {
      setSelectedTeamId(teams[0].id);
    }
  }, [teams, selectedTeamId]);

  const activeTeam = teams.find((t) => t.id === selectedTeamId) || teams[0] || null;
  const members = activeTeam?.members || [];
  const onlineIds = new Set(onlineByTeam[activeTeam?.id] || []);
  const callParticipants = callParticipantsByTeam[activeTeam?.id] || [];
  const wsStatus = wsStatusByTeam[activeTeam?.id] || 'connecting';

  const loadMessages = async (silent = false) => {
    if (!activeTeam?.id) return;
    if (!silent) setLoadingMsgs(true);
    try {
      const qs = dmUserId ? `?dm_user_id=${encodeURIComponent(dmUserId)}` : '';
      const { data } = await api.get(`/team-chat/${activeTeam.id}/messages${qs}`);
      setMessages(data || []);
    } catch (err) {
      if (!silent) toast(extractErrorMessage(err), 'error');
    } finally {
      if (!silent) setLoadingMsgs(false);
    }
  };

  useEffect(() => {
    loadMessages(false);
  }, [activeTeam?.id, dmUserId]);

  // Fallback message sync when WebSocket is disconnected or waking up
  useEffect(() => {
    if (!activeTeam?.id || wsStatus === 'connected') return;
    const poll = setInterval(() => loadMessages(true), 4000);
    return () => clearInterval(poll);
  }, [activeTeam?.id, dmUserId, wsStatus]);

  useEffect(() => {
    const unsubMsg = subscribeMessages((incoming) => {
      if (!activeTeam || incoming.team_id !== activeTeam.id) return;
      const belongsToChannel = !dmUserId && !incoming.recipient_id;
      const belongsToDm =
        dmUserId &&
        ((incoming.sender_id === user?.id && incoming.recipient_id === dmUserId) ||
          (incoming.sender_id === dmUserId && incoming.recipient_id === user?.id));

      if (belongsToChannel || belongsToDm) {
        setMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
      }
    });

    const unsubTyping = subscribeTyping((teamId, data) => {
      if (!activeTeam || teamId !== activeTeam.id || data.user_id === user?.id) return;
      const matchesScope = dmUserId ? data.user_id === dmUserId && data.recipient_id === user?.id : !data.recipient_id;
      if (!matchesScope) return;
      if (data.is_typing) {
        setTypingUser(data.user_name);
        clearTimeout(typingTimerRef.current);
        typingTimerRef.current = setTimeout(() => setTypingUser(null), 2500);
      } else {
        setTypingUser(null);
      }
    });

    return () => {
      unsubMsg();
      unsubTyping();
    };
  }, [activeTeam?.id, dmUserId, subscribeMessages, subscribeTyping, user?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, typingUser]);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!text.trim() || !activeTeam || sending) return;
    const content = text.trim();
    setText('');
    setSending(true);
    try {
      const { data } = await api.post(`/team-chat/${activeTeam.id}/messages`, {
        content,
        recipient_id: dmUserId || null,
        message_type: 'text',
      });
      setMessages((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data]));
      sendWs(activeTeam.id, { type: 'typing', recipient_id: dmUserId || null, is_typing: false });
    } catch (err) {
      setText(content);
      toast(extractErrorMessage(err, 'Failed to send message'), 'error');
    } finally {
      setSending(false);
    }
  };

  const handleInputChange = (val) => {
    setText(val);
    if (activeTeam) {
      sendWs(activeTeam.id, { type: 'typing', recipient_id: dmUserId || null, is_typing: Boolean(val.trim()) });
    }
  };

  if (teams.length === 0) {
    return (
      <EmptyState
        icon={MessageSquare}
        title="Join or create a team first"
        description="Team Chat & Calls become available as soon as you belong to a team."
        action={
          <button type="button" onClick={() => navigate('/teams')} className="btn-primary">
            <Users className="h-4 w-4" /> Go to Team Workspace
          </button>
        }
      />
    );
  }

  const dmPartner = dmUserId ? members.find((m) => m.user_id === dmUserId)?.user : null;
  const inThisTeamCall = activeCall?.teamId === activeTeam?.id;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#15162B] dark:text-white">
            Team Chat &amp; Calls
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Real-time team messaging, direct messages, and peer-to-peer audio/video calls
          </p>
        </div>

        <select
          value={activeTeam?.id || ''}
          onChange={(e) => {
            setSelectedTeamId(e.target.value);
            setDmUserId(null);
          }}
          className="input-field sm:w-64"
        >
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              Team: {t.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[580px]">
        {/* Channels & Teammates Sidebar */}
        <div className="lg:col-span-3 card-surface p-4 flex flex-col gap-5">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
              Channels
            </p>
            <button
              type="button"
              onClick={() => setDmUserId(null)}
              className={`w-full flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors ${
                !dmUserId
                  ? 'bg-[#6257E8] text-white'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-[#EFEFFC] dark:hover:bg-[#25284A]'
              }`}
            >
              <span className="flex items-center gap-2">
                <Hash className="h-4 w-4" /> team-general
              </span>
              <span className="text-[10px] opacity-80">{onlineIds.size} online</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
              Teammates ({members.length})
            </p>
            <div className="space-y-1.5">
              {members
                .filter((m) => m.user_id !== user?.id)
                .map((m) => {
                  const isOnline = onlineIds.has(m.user_id);
                  const isSelected = dmUserId === m.user_id;
                  return (
                    <div
                      key={m.id}
                      className={`group flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 transition-colors ${
                        isSelected
                          ? 'bg-[#EFEFFC] dark:bg-[#25284A] text-[#6257E8] dark:text-[#A78BFA]'
                          : 'hover:bg-[#F7F7FC] dark:hover:bg-[#15162B]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setDmUserId(m.user_id)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                      >
                        <div className="relative shrink-0">
                          <Avatar name={m.user?.full_name} src={m.user?.avatar_url} size="sm" />
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-[#1D1F3A] ${
                              isOnline ? 'bg-[#22C55E]' : 'bg-slate-300 dark:bg-slate-600'
                            }`}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                            {m.user?.full_name}
                          </p>
                          <p className="text-[10px] text-slate-400">{isOnline ? 'Online' : 'Offline'}</p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            startOrJoinCall({
                              teamId: activeTeam.id,
                              mode: 'audio',
                              targetUserId: m.user_id,
                            })
                          }
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-[#EFEFFC] dark:hover:bg-[#25284A] hover:text-[#6257E8]"
                          title={`Audio call ${m.user?.full_name}`}
                        >
                          <Phone className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            startOrJoinCall({
                              teamId: activeTeam.id,
                              mode: 'video',
                              targetUserId: m.user_id,
                            })
                          }
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-[#EFEFFC] dark:hover:bg-[#25284A] hover:text-[#6257E8]"
                          title={`Video call ${m.user?.full_name}`}
                        >
                          <Video className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              {members.filter((m) => m.user_id !== user?.id).length === 0 && (
                <p className="text-xs text-slate-400 py-3">Invite teammates in Team Workspace to chat and call.</p>
              )}
            </div>
          </div>
        </div>

        {/* Main Chat + Call Stage */}
        <div className="lg:col-span-9 card-surface flex flex-col overflow-hidden h-[calc(100vh-230px)] min-h-[540px]">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[#E5E6F3] dark:border-[#2D3158]">
            <div className="flex items-center gap-2.5">
              {dmPartner ? (
                <>
                  <Avatar name={dmPartner.full_name} src={dmPartner.avatar_url} size="sm" />
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <span>{dmPartner.full_name}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          wsStatus === 'connected'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                        }`}
                      >
                        {wsStatus === 'connected' ? 'Live' : 'Connecting...'}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {onlineIds.has(dmPartner.user_id) ? 'Online now' : 'Direct Message'}
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EFEFFC] dark:bg-[#25284A] text-[#6257E8]">
                    <Hash className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <span>{activeTeam?.name} · team-general</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          wsStatus === 'connected'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300'
                        }`}
                      >
                        {wsStatus === 'connected' ? 'Live' : 'Connecting...'}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-400">{onlineIds.size} member(s) online</p>
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              {!inThisTeamCall && callParticipants.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    startOrJoinCall({
                      teamId: activeTeam.id,
                      mode: 'video',
                      isJoiningExisting: true,
                    })
                  }
                  className="btn-primary bg-[#22C55E] hover:bg-emerald-600 py-2 text-xs"
                >
                  <PhoneCall className="h-3.5 w-3.5" />
                  Join Active Call ({callParticipants.length})
                </button>
              )}

              {!inThisTeamCall && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      startOrJoinCall({
                        teamId: activeTeam.id,
                        mode: 'audio',
                        targetUserId: dmUserId || null,
                      })
                    }
                    className="btn-secondary py-2 text-xs"
                  >
                    <Phone className="h-3.5 w-3.5" /> Audio Call
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      startOrJoinCall({
                        teamId: activeTeam.id,
                        mode: 'video',
                        targetUserId: dmUserId || null,
                      })
                    }
                    className="btn-primary py-2 text-xs"
                  >
                    <Video className="h-3.5 w-3.5" /> Video Call
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Active Call Stage */}
          {inThisTeamCall && (
            <div className="bg-[#15162B] p-4 border-b border-[#2D3158] space-y-3">
              <div className="flex items-center justify-between text-xs text-white">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#22C55E] animate-pulse" />
                  <span className="font-bold">Live Team Call</span>
                  <span className="font-mono text-slate-300">{formatDuration(callSeconds)}</span>
                </div>
                <span className="text-[11px] text-slate-400">
                  {Object.keys(remoteStreams).length + 1} connected
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[290px] overflow-y-auto">
                <VideoTile
                  stream={localStream}
                  name={user?.full_name}
                  avatarUrl={user?.avatar_url}
                  muted
                  audioOn={audioEnabled}
                  videoOn={videoEnabled || screenSharing}
                  isSelf
                />
                {Object.entries(remoteStreams).map(([peerId, stream]) => {
                  const member = members.find((m) => m.user_id === peerId);
                  const participant = callParticipants.find((p) => p.user_id === peerId);
                  return (
                    <VideoTile
                      key={peerId}
                      stream={stream}
                      name={member?.user?.full_name || participant?.full_name || 'Teammate'}
                      avatarUrl={member?.user?.avatar_url || participant?.avatar_url}
                      audioOn={participant?.audio ?? true}
                      videoOn={participant?.video ?? true}
                    />
                  );
                })}
              </div>

              <div className="flex items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={toggleMute}
                  className={`rounded-xl px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 ${
                    audioEnabled ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-[#EF4444] text-white'
                  }`}
                >
                  {audioEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                  {audioEnabled ? 'Mute' : 'Unmuted Off'}
                </button>
                <button
                  type="button"
                  onClick={toggleCamera}
                  className={`rounded-xl px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 ${
                    videoEnabled ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  {videoEnabled ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
                  {videoEnabled ? 'Camera On' : 'Camera Off'}
                </button>
                <button
                  type="button"
                  onClick={toggleScreenShare}
                  className={`rounded-xl px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 ${
                    screenSharing ? 'bg-[#6257E8] text-white' : 'bg-white/15 text-white hover:bg-white/25'
                  }`}
                >
                  <MonitorUp className="h-4 w-4" />
                  {screenSharing ? 'Stop Share' : 'Share Screen'}
                </button>
                <button
                  type="button"
                  onClick={leaveCall}
                  className="rounded-xl bg-[#EF4444] hover:bg-red-600 px-4 py-2 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                >
                  <PhoneOff className="h-4 w-4" /> End Call
                </button>
              </div>
            </div>
          )}

          {/* Message Feed */}
          <div className="flex-1 overflow-y-auto p-5 space-y-3">
            {loadingMsgs ? (
              <p className="text-xs text-slate-400 text-center py-8">Loading messages...</p>
            ) : messages.length === 0 ? (
              <div className="text-center py-12 space-y-2">
                <MessageSquare className="h-8 w-8 mx-auto text-[#8B7CF6]" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  No messages here yet
                </p>
                <p className="text-xs text-slate-400">
                  Send a message below or start an audio/video call with your team!
                </p>
              </div>
            ) : (
              messages.map((m) => {
                if (m.message_type === 'call_event') {
                  return (
                    <div key={m.id} className="flex justify-center">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFEFFC] dark:bg-[#25284A] px-3 py-1 text-[11px] font-medium text-[#6257E8] dark:text-[#A78BFA]">
                        <PhoneCall className="h-3 w-3" />
                        {m.sender_name}: {m.content} · {formatDateTime(m.created_at)}
                      </span>
                    </div>
                  );
                }

                const isMine = m.sender_id === user?.id;
                return (
                  <div key={m.id} className={`flex items-end gap-2.5 ${isMine ? 'justify-end' : 'justify-start'}`}>
                    {!isMine && <Avatar name={m.sender_name} src={m.sender_avatar} size="xs" />}
                    <div
                      className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm ${
                        isMine
                          ? 'bg-[#6257E8] text-white'
                          : 'bg-[#F7F7FC] dark:bg-[#15162B] border border-[#E5E6F3] dark:border-[#2D3158] text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {!isMine && (
                        <p className="text-[11px] font-bold text-[#6257E8] dark:text-[#A78BFA] mb-0.5">
                          {m.sender_name}
                        </p>
                      )}
                      <p className="whitespace-pre-wrap break-words">{m.content}</p>
                      <p className={`text-[10px] mt-1 ${isMine ? 'text-indigo-100 text-right' : 'text-slate-400'}`}>
                        {formatDateTime(m.created_at)}
                      </p>
                    </div>
                  </div>
                );
              })
            )}

            {typingUser && (
              <p className="text-xs italic text-slate-400">{typingUser} is typing...</p>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Composer */}
          <form onSubmit={handleSend} className="p-3.5 border-t border-[#E5E6F3] dark:border-[#2D3158] flex gap-2">
            <input
              type="text"
              value={text}
              onChange={(e) => handleInputChange(e.target.value)}
              placeholder={
                dmPartner ? `Message ${dmPartner.full_name}...` : `Message #${activeTeam?.name} team-general...`
              }
              className="input-field flex-1"
            />
            <button type="submit" disabled={sending || !text.trim()} className="btn-primary">
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
