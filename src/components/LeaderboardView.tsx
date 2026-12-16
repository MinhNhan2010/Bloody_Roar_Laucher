import React, { useState } from 'react';
import { Award, History, Save, Trophy, UserCheck } from 'lucide-react';
import {
  BLOODY_ROAR_GAMES,
  REGIONS,
  ZOANTHROPE_FIGHTERS,
} from '../../shared/bloodyRoarCatalog.js';
import { GameCatalogEntry, MatchRecord, PlayerProfile } from '../types';

interface LeaderboardViewProps {
  profile: PlayerProfile;
  leaderboard: PlayerProfile[];
  recentMatches: MatchRecord[];
  onSaveProfile: (update: {
    callsign: string;
    favoriteFighter: string;
    favoriteGame: string;
    region: string;
  }) => void;
}

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({
  profile,
  leaderboard,
  recentMatches,
  onSaveProfile,
}) => {
  const games = BLOODY_ROAR_GAMES as GameCatalogEntry[];
  const [callsign, setCallsign] = useState(profile.callsign);
  const [favoriteFighter, setFavoriteFighter] = useState(profile.favoriteFighter);
  const [favoriteGame, setFavoriteGame] = useState(profile.favoriteGame);
  const [region, setRegion] = useState(profile.region);
  const [savedFlag, setSavedFlag] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveProfile({
      callsign: callsign.trim() || profile.callsign,
      favoriteFighter,
      favoriteGame,
      region,
    });
    setSavedFlag(true);
    setTimeout(() => setSavedFlag(false), 2000);
  };

  return (
    <div className="grid-2">
      {/* Left: Elo Leaderboard + Match History */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              <Trophy size={18} style={{ color: 'var(--accent-amber)' }} />
              Bảng Xếp Hạng Elo Toàn Sảnh
            </h2>
            <span className="tag mono">Hệ số K = 32</span>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Hạng</th>
                  <th>Đấu Sĩ</th>
                  <th>Zoanthrope Chính</th>
                  <th>Khu Vực</th>
                  <th>Thắng / Thua</th>
                  <th>Elo</th>
                </tr>
              </thead>
              <tbody>
                {leaderboard.map((entry, idx) => {
                  const fighter = ZOANTHROPE_FIGHTERS.find((f) => f.id === entry.favoriteFighter);
                  const isMe = entry.sessionId === profile.sessionId;
                  return (
                    <tr key={entry.sessionId}>
                      <td className="mono">#{idx + 1}</td>
                      <td>
                        <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span className={`dot ${entry.online ? 'online' : ''}`} />
                          {entry.callsign}
                          {isMe && <span className="tag warn">Bạn</span>}
                        </div>
                      </td>
                      <td>
                        {fighter ? `${fighter.name} (${fighter.beast})` : entry.favoriteFighter}
                      </td>
                      <td>{entry.region}</td>
                      <td className="mono">
                        {entry.wins}W - {entry.losses}L
                      </td>
                      <td className="mono" style={{ fontWeight: 700, color: 'var(--accent-amber)' }}>
                        {entry.elo}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              <History size={18} style={{ color: 'var(--accent-crimson)' }} />
              Lịch Sử Trận Đấu Gần Đây
            </h2>
          </div>
          {recentMatches.length === 0 ? (
            <p style={{ color: 'var(--text-secondary)' }}>Chưa có trận đấu nào được ghi nhận.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {recentMatches.map((m) => (
                <div
                  key={m.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>
                      {m.hostName}{' '}
                      <span className="mono" style={{ color: 'var(--accent-amber)' }}>
                        {m.hostScore} – {m.guestScore}
                      </span>{' '}
                      {m.guestName}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {m.gameTitle} ({m.discSerial} • {m.discRegion}) • {m.transport} • {m.avgPingMs} ms
                    </div>
                  </div>
                  <div className="tag-list mono">
                    <span className={`tag ${m.hostEloDelta >= 0 ? 'ok' : 'danger'}`}>
                      P1 {m.hostEloDelta >= 0 ? `+${m.hostEloDelta}` : m.hostEloDelta}
                    </span>
                    <span className={`tag ${m.guestEloDelta >= 0 ? 'ok' : 'danger'}`}>
                      P2 {m.guestEloDelta >= 0 ? `+${m.guestEloDelta}` : m.guestEloDelta}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right: Fighter Profile Editor */}
      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">
            <UserCheck size={18} style={{ color: 'var(--accent-emerald)' }} />
            Hồ Sơ Đấu Sĩ Của Bạn
          </h2>
          <span className="tag warn mono">
            <Award size={12} /> {profile.elo} Elo
          </span>
        </div>

        <form onSubmit={handleSave}>
          <div className="field">
            <label htmlFor="profile-callsign">Biệt danh thi đấu (Callsign)</label>
            <input
              id="profile-callsign"
              type="text"
              className="input"
              maxLength={28}
              value={callsign}
              onChange={(e) => setCallsign(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="profile-fighter">Nhân vật Zoanthrope đại diện</label>
            <select
              id="profile-fighter"
              className="select"
              value={favoriteFighter}
              onChange={(e) => setFavoriteFighter(e.target.value)}
            >
              {ZOANTHROPE_FIGHTERS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} — Hóa thú: {f.beast} ({f.style})
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="profile-game">Phần game sở trường</label>
            <select
              id="profile-game"
              className="select"
              value={favoriteGame}
              onChange={(e) => setFavoriteGame(e.target.value)}
            >
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  Phần {g.order}: {g.title}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="profile-region">Khu vực máy chủ ưu tiên</label>
            <select
              id="profile-region"
              className="select"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
            >
              {REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <button type="submit" id="btn-save-profile" className="btn btn-primary" style={{ width: '100%' }}>
            <Save size={15} />
            {savedFlag ? 'Đã Cập Nhật Hồ Sơ!' : 'Lưu Hồ Sơ Đấu Sĩ'}
          </button>
        </form>
      </div>
    </div>
  );
};
