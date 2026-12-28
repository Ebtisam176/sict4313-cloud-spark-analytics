import './Navbar.css'

function Navbar({ title, onMenuClick, menuOpen }) {
  return (
    <header className="top-header">
      <button
        className="mobile-menu"
        type="button"
        aria-label="Open navigation"
        aria-expanded={menuOpen}
        aria-controls="main-navigation"
        onClick={onMenuClick}
      >
        &#9776;
      </button>
      <h2>{title}</h2>
      <div className="header-actions">
        <button className="notification-button" type="button" aria-label="Notifications">
          &#128276;
        </button>
        <div className="user-avatar" title="Current user">AM</div>
      </div>
    </header>
  )
}

export default Navbar
