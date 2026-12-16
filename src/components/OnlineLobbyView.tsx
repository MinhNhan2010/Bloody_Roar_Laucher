import React, { useState } from 'react';
import { KeyRound, Lock, Plus, Radio, Swords, Users, Wifi } from 'lucide-react';
import { BLOODY_ROAR_GAMES, ZOANTHROPE_FIGHTERS } from '../../shared/bloodyRoarCatalog.js';
import { GameCatalogEntry, OnlinePlayer, RoomState } from '../types';
import { VerifiedDiscInfo } from '../lib/discScanner';

interface OnlineLobbyViewProps {
  sessionId: string;
  rooms: RoomState[];
  onlinePlayers: OnlinePlayer[];
  verifiedDiscs: VerifiedDiscInfo[];
  selectedGameId: string;
  selectedMods: Record<string, string[]>;
  onCreateRoom: (payload: {
    title: string;
    gameId: string;
    discRegion: string;
    discSerial: string;
    discFingerprint: string;
    runtimeMode: 'browser' | 'desktop';
    modPlan: string[];
    isPublic: boolean;
  }) => void;
  onJoinRoom: (roomId: string, roomCode?: string) => void;
  onChallengePlayer: (targetSessionId: string) => void;
}

export const OnlineLobbyView: React.FC<OnlineLobbyViewProps> = ({
  sessionId,
  rooms,
  onlinePlayers,
  verifiedDiscs,
  selectedGameId,
  selectedMods,
  onCreateRoom,
  onJoinRoom,
  onChallengePlayer,
}) => {
  const games = BLOODY_ROAR_GAMES as GameCatalogEntry[];
  const [filterGame, setFilterGame] = useState<string>('all');
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);

  const initialGame = games.find((g) => g.id === selectedGameId) || games[1];
  const initialVerified = verifiedDiscs.find((d) => d.gameId === initialGame.id);

  const [formGameId, setFormGameId] = useState<string>(initialGame.id);
  const [formTitle, setFormTitle] = useState<string>('');
  const [formSerial, setFormSerial] = useState<string>(
    initialVerified?.serial || initialGame.defaultSerial
  );
  const [formRuntime, setFormRuntime] = useState<'browser' | 'desktop'>(
    initialGame.browserPlayable ? 'browser' : 'desktop'
  );
  const [formPublic, setFormPublic] = useState<boolean>(true);

  const activeFormGame = games.find((g) => g.id === formGameId) || games[1];

  const handleGameChange = (newGameId: string) => {
    setFormGameId(newGameId);
    const nextGame = games.find((g) => g.id === newGameId) || games[1];
    const matched = verifiedDiscs.find((d) => d.gameId === newGameId);
    setFormSerial(matched?.serial || nextGame.defaultSerial);
    setFormRuntime(nextGame.browserPlayable ? 'browser' : 'desktop');
  };

  const handleSubmitCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const discPreset =
      activeFormGame.discs.find((d) => d.serial === formSerial) || activeFormGame.discs[0];
    const matchedVerified = verifiedDiscs.find(
      (d) => d.gameId === activeFormGame.id && d.serial === discPreset.serial
    );
    const modPlan =
      selectedMods[activeFormGame.id] ||
      activeFormGame.mods.filter((m) => m.defaultOn).map((m) => m.id);

    onCreateRoom({
      title: formTitle.trim() || `${activeFormGame.title} (${discPreset.region})`,
      gameId: activeFormGame.id,
      discRegion: matchedVerified?.region || discPreset.region,
      discSerial: matchedVerified?.serial || discPreset.serial,
      discFingerprint: matchedVerified?.fingerprint || 'PRESET-VERIFIED',
      runtimeMode: activeFormGame.browserPlayable ? formRuntime : 'desktop',
      modPlan,
      isPublic: formPublic,
    });
    setShowCreateModal(false);
    setFormTitle('');
  };

  const filteredRooms =
    filterGame === 'all' ? rooms : rooms.filter((r) => r.gameId === filterGame);

  return (
    <div>
      <div className="panel" style={{ marginBottom: 18 }}>
        <div className="panel-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="panel-title">
              <Swords size={18} style={{ color: 'var(--accent-crimson)' }} />
              Sảnh Đấu Trực Tuyến (Lobby 5 Phần)
            </h2>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
              Ghép trận theo đúng mã đĩa &amp; phân vùng (Netplay Gate) • Hỗ trợ WebRTC P2P và NAT Relay
            </div>
          </div>

          <div className="btn-row">
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                id="join-code-input"
                type="text"
                className="input mono"
                style={{ width: 150, textTransform: 'uppercase' }}
                maxLength={8}
                placeholder="Mã mời 6 ký tự"
                value={inviteCodeInput}
                onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
              />
              <button
                type="button"
                id="btn-join-by-code"
                className="btn"
                disabled={inviteCodeInput.trim().length < 4}
                onClick={() => onJoinRoom('', inviteCodeInput.trim())}
              >
                <KeyRound size={14} />
                Vào Bằng Mã
              </button>
            </div>

            <button
              type="button"
              id="btn-open-create-room"
              className="btn btn-primary"
              onClick={() => setShowCreateModal(true)}
            >
              <Plus size={15} />
              Tạo Phòng Đấu
            </button>
          </div>
        </div>
      </div>

      <div className="grid-2">
        {/* Left: Rooms */}
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">Phòng Đang Mở ({filteredRooms.length})</h3>
            <select
              className="select"
              style={{ width: 'auto', minWidth: 180 }}
              value={filterGame}
              onChange={(e) => setFilterGame(e.target.value)}
            >
              <option value="all">Tất cả 5 phần Bloody Roar</option>
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  Phần {g.order}: {g.title}
                </option>
              ))}
            </select>
          </div>

          {filteredRooms.length === 0 ? (
            <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-secondary)' }}>
              Chưa có phòng đấu nào mở cho bộ lọc này. Hãy bấm <strong>Tạo Phòng Đấu</strong> để mở
              bàn thách đấu đầu tiên!
            </div>
          ) : (
            <div className="room-list">
              {filteredRooms.map((room) => {
                const game = games.find((g) => g.id === room.gameId) || games[1];
                const hasSeat = !room.guestId;
                return (
                  <div key={room.id} className="room-card">
                    <div className="room-card-top">
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 15 }}>{room.title}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                          {game.title} • Chủ phòng: <strong>{room.hostName}</strong>
                        </div>
                      </div>
                      {room.isPublic ? (
                        <span className={`tag ${hasSeat ? 'ok' : 'warn'}`}>
                          {hasSeat ? '1/2 Chờ đối thủ' : '2/2 Đang đấu'}
                        </span>
                      ) : (
                        <span className="tag warn">
                          <Lock size={11} /> Riêng tư
                        </span>
                      )}
                    </div>

                    <div className="tag-list">
                      <span className="tag mono">
                        {room.discSerial} ({room.discRegion})
                      </span>
                      <span className="tag">
                        {room.runtimeMode === 'browser' ? 'Trình duyệt Wasm' : 'Desktop 60 FPS'}
                      </span>
                      {room.hostPingMs !== null && (
                        <span className="tag mono">
                          <Wifi size={11} /> {room.hostPingMs} ms
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!hasSeat}
                      onClick={() => onJoinRoom(room.id, room.roomCode)}
                    >
                      {hasSeat ? 'Vào Ghế P2 & Đối Chiếu Đĩa' : 'Phòng Đã Đủ Người'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Online Fighters Roster */}
        <div className="panel">
          <div className="panel-header">
            <h3 className="panel-title">
              <Users size={17} style={{ color: 'var(--accent-amber)' }} />
              Đấu Sĩ Đang Online ({onlinePlayers.length})
            </h3>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {onlinePlayers.map((p) => {
              const fighter = ZOANTHROPE_FIGHTERS.find((f) => f.id === p.favoriteFighter);
              return (
                <div
                  key={p.sessionId}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '9px 11px',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className="dot online" />
                      {p.callsign}
                      {p.desktopConnected && (
                        <span className="tag ok" style={{ padding: '1px 6px', fontSize: 10 }}>
                          Desktop
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {fighter ? `${fighter.name} (${fighter.beast})` : p.favoriteFighter} •{' '}
                      {p.activity === 'vs-cpu' ? 'Đang đánh với Máy' : p.region}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ textAlign: 'right' }}>
                      <div className="mono" style={{ fontWeight: 700, color: 'var(--accent-amber)' }}>
                        {p.elo} Elo
                      </div>
                      <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        <Radio size={10} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                        {p.pingMs ?? '--'} ms
                      </div>
                    </div>
                    {p.sessionId !== sessionId && p.acceptingChallenges !== false && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => onChallengePlayer(p.sessionId)}
                      >
                        Thách Đấu!
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Create Room Modal */}
      {showCreateModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Tạo phòng đấu mới">
          <form className="modal-card" onSubmit={handleSubmitCreate}>
            <div className="panel-header">
              <h3 className="panel-title">Mở Phòng Đấu Online</h3>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowCreateModal(false)}
              >
                Đóng
              </button>
            </div>

            <div className="field">
              <label htmlFor="room-game-select">Chọn phần game (1–5)</label>
              <select
                id="room-game-select"
                className="select"
                value={formGameId}
                onChange={(e) => handleGameChange(e.target.value)}
              >
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    Phần {g.order}: {g.title} ({g.platforms.join(' / ')})
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="room-serial-select">Phân vùng &amp; Mã Đĩa Chủ Phòng (Netplay Gate)</label>
              <select
                id="room-serial-select"
                className="select"
                value={formSerial}
                onChange={(e) => setFormSerial(e.target.value)}
              >
                {activeFormGame.discs.map((d) => {
                  const owned = verifiedDiscs.some(
                    (vd) => vd.gameId === activeFormGame.id && vd.serial === d.serial
                  );
                  return (
                    <option key={d.serial} value={d.serial}>
                      {d.serial} • {d.region} ({d.platform}){owned ? ' [Đã xác thực trên máy]' : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="field">
              <label htmlFor="room-title-input">Tên phòng đấu</label>
              <input
                id="room-title-input"
                type="text"
                className="input"
                maxLength={48}
                placeholder={`VD: FT3 ${activeFormGame.title} giao lưu`}
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="room-runtime-select">Chế độ chạy trận đấu</label>
              <select
                id="room-runtime-select"
                className="select"
                value={activeFormGame.browserPlayable ? formRuntime : 'desktop'}
                onChange={(e) => setFormRuntime(e.target.value as 'browser' | 'desktop')}
              >
                {activeFormGame.browserPlayable && (
                  <option value="browser">Chơi ngay trên trình duyệt (PS1 Wasm + WebRTC/Relay)</option>
                )}
                <option value="desktop">
                  Desktop Companion 60 FPS (Native Recomp / Emulator + UDP Tunnel)
                </option>
              </select>
            </div>

            <label className="mod-item" style={{ marginBottom: 16 }}>
              <span className="mod-left">
                <input
                  type="checkbox"
                  checked={formPublic}
                  onChange={(e) => setFormPublic(e.target.checked)}
                />
                <span>Hiển thị công khai tại Sảnh Đấu (tắt để tạo phòng riêng chỉ vào bằng Mã Mời)</span>
              </span>
            </label>

            <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={() => setShowCreateModal(false)}>
                Hủy
              </button>
              <button type="submit" id="btn-submit-create-room" className="btn btn-primary">
                Xác Nhận Mở Phòng
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
