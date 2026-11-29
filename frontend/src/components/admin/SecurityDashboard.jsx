import React, { useState, useEffect } from 'react';
import './SecurityDashboard.css';
import { API_BASE } from '../../config/api';

import Icon from '../common/Icon';
/**
 * SecurityDashboard Component
 * Admin security monitoring dashboard for authentication system
 * 
 * Features:
 * - Recent login attempts (successful and failed)
 * - Locked accounts management
 * - Login patterns and security metrics
 * - Real-time alerts for suspicious activities
 * - IP-based activity tracking
 * 
 * Requirements Validation: 10.6 - Admin security dashboard for monitoring
 */
const SecurityDashboard = () => {
  const [loading, setLoading] = useState(true);
  const [auditLogs, setAuditLogs] = useState([]);
  const [statistics, setStatistics] = useState({
    todayLogins: 0,
    failedAttempts: 0,
    lockedAccounts: 0,
    suspiciousActivities: 0
  });
  const [timeRange, setTimeRange] = useState('24h'); // 24h, 7d, 30d
  const [error, setError] = useState(null);
  const [lockedAccounts, setLockedAccounts] = useState([]);
  const [unlockingId, setUnlockingId] = useState(null);
  const [notice, setNotice] = useState(null);

  const authHeaders = () => ({ 'Authorization': `Bearer ${localStorage.getItem('auth_token')}` });

  const fetchLockedAccounts = async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/locked-accounts`, { headers: authHeaders() });
      if (res.ok) {
        const json = await res.json();
        setLockedAccounts(json.data || []);
      }
    } catch (e) {
      // section simply stays empty
    }
  };

  const handleUnlock = async (account) => {
    try {
      setUnlockingId(account.user_id);
      setNotice(null);
      const res = await fetch(`${API_BASE}/admin/unlock-account/${account.user_id}`, {
        method: 'POST',
        headers: authHeaders()
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error?.message || 'Không thể mở khoá tài khoản');
      setNotice({ type: 'success', text: `Đã mở khoá tài khoản ${account.email}` });
      fetchLockedAccounts();
      fetchSecurityData();
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    } finally {
      setUnlockingId(null);
    }
  };

  useEffect(() => {
    fetchLockedAccounts();
  }, []);

  useEffect(() => {
    fetchSecurityData();
  }, [timeRange]);

  const fetchSecurityData = async () => {
    try {
      setLoading(true);
      setError(null);

      // Absolute API URL: a relative '/api/...' hit the React dev server (no proxy) and got HTML back.
      // useAuth() does not expose the token, so read it from storage like the rest of the app.
      const token = localStorage.getItem('auth_token');

      // Fetch audit logs
      const logsResponse = await fetch(`${API_BASE}/admin/audit-logs`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (logsResponse.ok) {
        const logsData = await logsResponse.json();
        setAuditLogs(logsData.data || []);
      }

      // Fetch statistics
      const statsResponse = await fetch(`${API_BASE}/admin/security-statistics`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (statsResponse.ok) {
        const statsData = await statsResponse.json();
        setStatistics(statsData.statistics || statistics);
      }

      setLoading(false);
    } catch (error) {
      console.error('Failed to fetch security data:', error);
      setError('Không thể tải dữ liệu bảo mật');
      setLoading(false);
    }
  };

  const formatTimestamp = (timestamp) => {
    const date = new Date(timestamp);
    return date.toLocaleString('vi-VN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  };

  const getActionIcon = (action) => {
    const icons = {
      'login': <Icon name="checkCircle" size="1em" className="ic-inline" />,
      'login_failed': <Icon name="xCircle" size="1em" className="ic-inline" />,
      'logout': <Icon name="hand" size="1em" className="ic-inline" />,
      'register': <Icon name="note" size="1em" className="ic-inline" />,
      'register_failed': <Icon name="alert" size="1em" className="ic-inline" />,
      'password_change': <Icon name="key" size="1em" className="ic-inline" />,
      'password_reset_request': <Icon name="lock" size="1em" className="ic-inline" />,
      'password_reset': <Icon name="unlock" size="1em" className="ic-inline" />,
      'profile_update': <Icon name="edit" size="1em" className="ic-inline" />,
      'role_change': <Icon name="crown" size="1em" className="ic-inline" />,
      'suspicious_activity': <Icon name="alert" size="1em" className="ic-inline" />
    };
    return icons[action] || <Icon name="chart" size="1em" className="ic-inline" />;
  };

  const getActionLabel = (action) => {
    const labels = {
      'login': 'Đăng nhập',
      'login_failed': 'Đăng nhập thất bại',
      'logout': 'Đăng xuất',
      'register': 'Đăng ký',
      'register_failed': 'Đăng ký thất bại',
      'password_change': 'Đổi mật khẩu',
      'password_reset_request': 'Yêu cầu đặt lại mật khẩu',
      'password_reset': 'Đặt lại mật khẩu',
      'profile_update': 'Cập nhật hồ sơ',
      'role_change': 'Thay đổi vai trò',
      'suspicious_activity': 'Hoạt động đáng ngờ'
    };
    return labels[action] || action;
  };

  const getStatusClass = (success) => {
    return success ? 'status-success' : 'status-failed';
  };

  if (loading) {
    return (
      <div className="security-dashboard">
        <div className="dashboard-header">
          <h2><Icon name="lock" size="1em" className="ic-inline" /> Giám sát bảo mật</h2>
        </div>
        <div className="loading-container">
          <div className="loading-spinner"></div>
          <p>Đang tải dữ liệu bảo mật...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="security-dashboard">
        <div className="dashboard-header">
          <h2><Icon name="lock" size="1em" className="ic-inline" /> Giám sát bảo mật</h2>
        </div>
        <div className="error-container">
          <div className="error-icon"><Icon name="alert" size="1em" className="ic-inline" /></div>
          <p>{error}</p>
          <button onClick={fetchSecurityData} className="btn-retry">
            Thử lại
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="security-dashboard">
      {/* Dashboard Header */}
      <div className="dashboard-header">
        <div>
          <h2><Icon name="lock" size="1em" className="ic-inline" /> Giám sát bảo mật</h2>
          <p>Theo dõi hoạt động đăng nhập và bảo mật hệ thống</p>
        </div>
        <div className="header-actions">
          <select
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value)}
            className="time-range-select"
          >
            <option value="24h">24 giờ qua</option>
            <option value="7d">7 ngày qua</option>
            <option value="30d">30 ngày qua</option>
          </select>
          <button onClick={fetchSecurityData} className="btn-refresh">
            <Icon name="refresh" size="1em" className="ic-inline" /> Làm mới
          </button>
        </div>
      </div>

      {/* Statistics Cards */}
      <div className="security-stats">
        <div className="stat-card">
          <div className="stat-icon success"><Icon name="checkCircle" size="1em" className="ic-inline" /></div>
          <div className="stat-content">
            <div className="stat-value">{statistics.todayLogins}</div>
            <div className="stat-label">Đăng nhập hôm nay</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon danger"><Icon name="xCircle" size="1em" className="ic-inline" /></div>
          <div className="stat-content">
            <div className="stat-value">{statistics.failedAttempts}</div>
            <div className="stat-label">Lần đăng nhập thất bại</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon warning"><Icon name="lock" size="1em" className="ic-inline" /></div>
          <div className="stat-content">
            <div className="stat-value">{statistics.lockedAccounts}</div>
            <div className="stat-label">Tài khoản bị khóa</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon alert"><Icon name="alert" size="1em" className="ic-inline" /></div>
          <div className="stat-content">
            <div className="stat-value">{statistics.suspiciousActivities}</div>
            <div className="stat-label">Hoạt động đáng ngờ</div>
          </div>
        </div>
      </div>

      {/* Locked accounts */}
      <div className="audit-logs-section">
        <h3><Icon name="lock" size="1em" className="ic-inline" /> Tài khoản đang bị khoá</h3>
        {notice && (
          <div
            role="status"
            style={{
              margin: '0 0 12px',
              padding: '10px 14px',
              borderRadius: 8,
              background: notice.type === 'success' ? '#ecfdf5' : '#fef2f2',
              color: notice.type === 'success' ? '#065f46' : '#991b1b'
            }}
          >
            {notice.text}
          </div>
        )}
        {lockedAccounts.length === 0 ? (
          <div className="no-data">
            <p>Không có tài khoản nào đang bị khoá</p>
          </div>
        ) : (
          <div className="audit-table-container">
            <table className="audit-table">
              <thead>
                <tr>
                  <th>Người dùng</th>
                  <th>Email</th>
                  <th>Vai trò</th>
                  <th>Số lần sai</th>
                  <th>Khoá đến</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {lockedAccounts.map((acc) => (
                  <tr key={acc.user_id}>
                    <td>{acc.full_name}</td>
                    <td>{acc.email}</td>
                    <td>{acc.role}</td>
                    <td>{acc.login_attempts}</td>
                    <td>{formatTimestamp(acc.locked_until)}</td>
                    <td>
                      <button
                        className="btn-refresh"
                        onClick={() => handleUnlock(acc)}
                        disabled={unlockingId === acc.user_id}
                      >
                        {unlockingId === acc.user_id ? 'Đang mở…' : <><Icon name="unlock" size="1em" className="ic-inline" /> Mở khoá</>}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Audit Logs Table */}
      <div className="audit-logs-section">
        <h3><Icon name="clipboard" size="1em" className="ic-inline" /> Nhật ký kiểm toán</h3>
        
        {auditLogs.length === 0 ? (
          <div className="no-data">
            <div className="no-data-icon"><Icon name="inbox" size="1em" className="ic-inline" /></div>
            <p>Không có dữ liệu nhật ký trong khoảng thời gian này</p>
          </div>
        ) : (
          <div className="audit-table-container">
            <table className="audit-table">
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Hành động</th>
                  <th>Người dùng</th>
                  <th>Địa chỉ IP</th>
                  <th>Trạng thái</th>
                  <th>Chi tiết</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((log) => (
                  <tr key={log.log_id}>
                    <td className="timestamp-cell">
                      {formatTimestamp(log.timestamp)}
                    </td>
                    <td className="action-cell">
                      <span className="action-icon">{getActionIcon(log.action)}</span>
                      <span className="action-label">{getActionLabel(log.action)}</span>
                    </td>
                    <td className="user-cell">
                      {log.user_id ? `User ${log.user_id}` : 'N/A'}
                    </td>
                    <td className="ip-cell">
                      <code>{log.ip_address}</code>
                    </td>
                    <td className="status-cell">
                      <span className={`status-badge ${getStatusClass(log.success)}`}>
                        {log.success ? 'Thành công' : 'Thất bại'}
                      </span>
                    </td>
                    <td className="details-cell">
                      {log.failure_reason ? (
                        <span className="failure-reason" title={log.failure_reason}>
                          {log.failure_reason.substring(0, 50)}
                          {log.failure_reason.length > 50 ? '...' : ''}
                        </span>
                      ) : (
                        <span className="no-details">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Security Alerts */}
      <div className="security-alerts">
        <h3><Icon name="alert" size="1em" className="ic-inline" /> Cảnh báo bảo mật</h3>
        <div className="alerts-list">
          {statistics.failedAttempts > 10 && (
            <div className="alert alert-danger">
              <span className="alert-icon"><Icon name="alert" size="1em" className="ic-inline" /></span>
              <div className="alert-content">
                <div className="alert-title">Nhiều lần đăng nhập thất bại</div>
                <div className="alert-message">
                  Phát hiện {statistics.failedAttempts} lần đăng nhập thất bại trong {timeRange === '24h' ? '24 giờ' : timeRange === '7d' ? '7 ngày' : '30 ngày'} qua
                </div>
              </div>
            </div>
          )}

          {statistics.lockedAccounts > 0 && (
            <div className="alert alert-warning">
              <span className="alert-icon"><Icon name="lock" size="1em" className="ic-inline" /></span>
              <div className="alert-content">
                <div className="alert-title">Tài khoản bị khóa</div>
                <div className="alert-message">
                  Có {statistics.lockedAccounts} tài khoản đang bị khóa do đăng nhập sai quá nhiều lần
                </div>
              </div>
            </div>
          )}

          {statistics.suspiciousActivities > 0 && (
            <div className="alert alert-critical">
              <span className="alert-icon"><Icon name="alert" size="1em" className="ic-inline" /></span>
              <div className="alert-content">
                <div className="alert-title">Hoạt động đáng ngờ</div>
                <div className="alert-message">
                  Phát hiện {statistics.suspiciousActivities} hoạt động đáng ngờ cần xem xét
                </div>
              </div>
            </div>
          )}

          {statistics.failedAttempts <= 10 && 
           statistics.lockedAccounts === 0 && 
           statistics.suspiciousActivities === 0 && (
            <div className="alert alert-success">
              <span className="alert-icon"><Icon name="checkCircle" size="1em" className="ic-inline" /></span>
              <div className="alert-content">
                <div className="alert-title">Hệ thống an toàn</div>
                <div className="alert-message">
                  Không phát hiện hoạt động bất thường trong khoảng thời gian này
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SecurityDashboard;
