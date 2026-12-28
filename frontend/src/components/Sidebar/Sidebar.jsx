import './Sidebar.css'

const navigation = [
  { id: 'upload', label: 'Upload File', icon: '\u21E7' },
  { id: 'operations', label: 'Select Operations', icon: '\u2699' },
  { id: 'status', label: 'Task Status', icon: '\u25C9' },
  { id: 'history', label: 'Task History', icon: '\u25F7' },
  { id: 'results', label: 'Results', icon: '\u25A6' },
]

function Sidebar({ activePage, onNavigate, open, demoMode, onDemoModeChange }) {
  return (
    <aside id="main-navigation" className={open ? 'sidebar open' : 'sidebar'}>
      <div className="brand">
        <div className="brand-mark">C</div>
        <div>
          <strong>CloudFlow</strong>
          <span>Data Platform</span>
        </div>
      </div>
      <nav className="sidebar-nav" aria-label="Main navigation">
        <p>WORKSPACE</p>
        {navigation.map((item) => (
          <button
            key={item.id}
            type="button"
            className={activePage === item.id ? 'nav-item active' : 'nav-item'}
            aria-current={activePage === item.id ? 'page' : undefined}
            onClick={() => onNavigate(item.id)}
          >
            <span className="nav-icon">{item.icon}</span>
            {item.label}
          </button>
        ))}
      </nav>
      <div className="demo-mode-control">
        <button
          type="button"
          className={demoMode ? 'demo-mode-button active' : 'demo-mode-button'}
          aria-pressed={demoMode}
          onClick={() => onDemoModeChange(!demoMode)}
        >
          {demoMode ? 'Return to Main Workspace' : 'Open Workspace'}
        </button>
      </div>
      <div className="sidebar-footer">
        <div className="help-icon">?</div>
        <div>
          <strong>Need help?</strong>
          <span>View documentation</span>
        </div>
      </div>
    </aside>
  )
}

export default Sidebar
