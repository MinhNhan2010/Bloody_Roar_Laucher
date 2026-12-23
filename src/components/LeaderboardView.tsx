import React, { useState } from 'react';
import { History, Save, Trophy, UserCheck } from 'lucide-react';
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
      <div className="stack-md">
        <div className="panel">
          <div className="panel-header">
            <h1 className="panel-title">
              <Trophy size={16} style={{ color: 'var(--accent-amber)' }} />
              Bảng Xếp Hạng Đấu Sĩ
            </h1>
            <span className="tag mono">Elo K=32</span>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Đấu Sĩ</th>
                  <th>Zoanthrope</th>
                  <th>Khu Vực</th>
                  <th>W – L</th>
                  <th>Elo</th>
                </tr>
              </thead>
              <tbody>
                {leaderboard.map((entry, idx) => {
                  const fighter = ZOANTHROPE_FIGHTERS.find((f) => f.id === entry.favoriteFighter);
                  const isMe = entry.sessionId === profile.sessionId;
                  return (
                    <tr key={entry.sessionId}>
                      <td className="mono">{idx + 1}</td>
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
                        {entry.wins}–{entry.losses}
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
              <History size={15} style={{ color: 'var(--accent-crimson)' }} />
              Nhật Ký Trận Đấu
            </h2>
          </div>
          {recentMatches.length === 0 ? (
            <div style={{ color: 'var(--text-secondary)', fontSize: 12.5 }}>
              Chưa có trận đấu xếp hạng nào được ghi nhận.
            </div>
          ) : (
            <div className="stack-sm">
              {recentMatches.map((m) => (
                <div key={m.id} className="list-row">
                  <div>
                    <div style={{ fontWeight: 600 }}>
                      {m.hostName}{' '}
                      <span className="mono" style={{ color: 'var(--accent-amber)' }}>
                        {m.hostScore}–{m.guestScore}
                      </span>{' '}
                      {m.guestName}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                      {m.gameTitle} ({m.discSerial}) • {m.avgPingMs}ms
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

      {/* Right: Fighter Profile Card */}
      <div className="panel">
        <div className="panel-header">
          <h2 className="panel-title">
            <UserCheck size={16} style={{ color: 'var(--accent-emerald)' }} />
            Thẻ Đấu Sĩ
          </h2>
          <span className="tag warn mono">{profile.elo} Elo</span>
        </div>

        <form onSubmit={handleSave}>
          <div className="field">
            <label htmlFor="profile-callsign">Biệt Danh (Callsign)</label>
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
            <label htmlFor="profile-fighter">Nhân Vật Đại Diện</label>
            <select
              id="profile-fighter"
              className="select"
              value={favoriteFighter}
              onChange={(e) => setFavoriteFighter(e.target.value)}
            >
              {ZOANTHROPE_FIGHTERS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} — {f.beast} ({f.style})
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="profile-game">Phần Sở Trường</label>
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
            <label htmlFor="profile-region">Khu Vực</label>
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

          <button
            type="submit"
            id="btn-save-profile"
            className="btn btn-primary"
            style={{ width: '100%' }}
          >
            <Save size={14} />
            {savedFlag ? 'Đã Lưu Hồ Sơ' : 'Lưu Hồ Sơ'}
          </button>
        </form>
      </div>
    </div>
  );
};
