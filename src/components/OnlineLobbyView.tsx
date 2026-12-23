import React, { useState } from 'react';
import { KeyRound, Lock, Plus, Users, Wifi } from 'lucide-react';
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
    <div className="stack-md">
      <div className="section-bar" style={{ marginBottom: 0 }}>
        <div className="btn-row">
          <select
            className="select-compact"
            aria-label="Lọc theo phần game"
            value={filterGame}
            onChange={(e) => setFilterGame(e.target.value)}
          >
            <option value="all">Tất cả 5 phần ({rooms.length} phòng)</option>
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                Phần {g.order}: {g.title}
              </option>
            ))}
          </select>
        </div>

        <div className="btn-row">
          <input
            id="join-code-input"
            type="text"
            className="input mono"
            style={{ width: 132, height: 32, padding: '0 9px', textTransform: 'uppercase' }}
            maxLength={8}
            placeholder="Mã phòng"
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
            <KeyRound size={13} />
            Vào Mã
          </button>

          <button
            type="button"
            id="btn-open-create-room"
            className="btn btn-primary"
            onClick={() => setShowCreateModal(true)}
          >
            <Plus size={14} />
            Tạo Phòng
          </button>
        </div>
      </div>

      <div className="grid-2">
        {/* Left: Open Rooms */}
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Phòng Đang Mở ({filteredRooms.length})</h2>
            <span className="tag mono">WebRTC P2P • NAT Relay</span>
          </div>

          {filteredRooms.length === 0 ? (
            <div style={{ padding: '28px 12px', textAlign: 'center', color: 'var(--text-secondary)' }}>
              Chưa có phòng đấu nào đang mở. Nhấn <strong>Tạo Phòng</strong> để mở bàn thách đấu.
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
                        <div style={{ fontWeight: 700, fontSize: 14 }}>{room.title}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                          {game.title} • Host: <strong>{room.hostName}</strong>
                        </div>
                      </div>
                      {room.isPublic ? (
                        <span className={`tag ${hasSeat ? 'ok' : 'warn'}`}>
                          {hasSeat ? '1/2 Chờ' : '2/2 Đầy'}
                        </span>
                      ) : (
                        <span className="tag warn">
                          <Lock size={10} /> Riêng tư
                        </span>
                      )}
                    </div>

                    <div className="tag-list">
                      <span className="tag mono">
                        {room.discSerial} ({room.discRegion})
                      </span>
                      <span className="tag">
                        {room.runtimeMode === 'browser' ? 'Web PS1' : 'Desktop 60Hz'}
                      </span>
                      {room.hostPingMs !== null && (
                        <span className="tag mono">
                          <Wifi size={10} /> {room.hostPingMs}ms
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!hasSeat}
                      onClick={() => onJoinRoom(room.id, room.roomCode)}
                    >
                      {hasSeat ? 'Vào Ghế P2' : 'Đang Thi Đấu'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Online Fighters */}
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              <Users size={15} style={{ color: 'var(--accent-amber)' }} />
              Đấu Sĩ Online ({onlinePlayers.length})
            </h2>
          </div>

          <div className="stack-sm">
            {onlinePlayers.map((p) => {
              const fighter = ZOANTHROPE_FIGHTERS.find((f) => f.id === p.favoriteFighter);
              return (
                <div key={p.sessionId} className="list-row">
                  <div>
                    <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className="dot online" />
                      {p.callsign}
                      {p.desktopConnected && <span className="tag ok">Desktop</span>}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                      {fighter ? `${fighter.name} (${fighter.beast})` : p.favoriteFighter} • {p.region}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ textAlign: 'right' }}>
                      <div className="mono" style={{ fontWeight: 700, color: 'var(--accent-amber)', fontSize: 12 }}>
                        {p.elo}
                      </div>
                      <div className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                        {p.pingMs ?? '--'}ms
                      </div>
                    </div>
                    {p.sessionId !== sessionId && p.acceptingChallenges !== false && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => onChallengePlayer(p.sessionId)}
                      >
                        Thách Đấu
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
              <h3 className="panel-title">Tạo Phòng Đấu Online</h3>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowCreateModal(false)}
              >
                Đóng
              </button>
            </div>

            <div className="field">
              <label htmlFor="room-game-select">Phần game</label>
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
              <label htmlFor="room-serial-select">Mã Đĩa &amp; Phân Vùng</label>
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
                      {d.serial} • {d.region} ({d.platform}){owned ? ' [Đã có đĩa]' : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="field">
              <label htmlFor="room-title-input">Tên phòng</label>
              <input
                id="room-title-input"
                type="text"
                className="input"
                maxLength={48}
                placeholder={`VD: FT3 ${activeFormGame.title}`}
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="room-runtime-select">Chế độ chạy</label>
              <select
                id="room-runtime-select"
                className="select"
                value={activeFormGame.browserPlayable ? formRuntime : 'desktop'}
                onChange={(e) => setFormRuntime(e.target.value as 'browser' | 'desktop')}
              >
                {activeFormGame.browserPlayable && (
                  <option value="browser">Trình duyệt (PS1 Wasm + WebRTC/Relay)</option>
                )}
                <option value="desktop">Desktop 60Hz (Native Recomp / Giả lập)</option>
              </select>
            </div>

            <label className="mod-item" style={{ marginBottom: 14 }}>
              <span className="mod-left">
                <input
                  type="checkbox"
                  checked={formPublic}
                  onChange={(e) => setFormPublic(e.target.checked)}
                />
                <span>Phòng công khai tại sảnh</span>
              </span>
            </label>

            <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={() => setShowCreateModal(false)}>
                Hủy
              </button>
              <button type="submit" id="btn-submit-create-room" className="btn btn-primary">
                Mở Phòng
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
