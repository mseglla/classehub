import FamilyAccessCard from "./FamilyAccessCard";

export default function FamilyPinAccessScreen({
  displayClassName,
  displaySchoolYear,
  pinInput,
  setPinInput,
  pinError,
  onSubmit,
  accessEmail,
  setAccessEmail,
  accessEmailStatus,
  accessEmailSending,
  showAccessEmailForm,
  setShowAccessEmailForm,
  onRequestAccessLink,
  signupUrl,
}) {
  return (
    <FamilyAccessCard title={displayClassName}>
      <p className="family-access-year">Curs {displaySchoolYear}</p>

      <p className="family-access-intro">
        Entra amb el PIN familiar per veure l'agenda i confirmar activitats.
      </p>

      <form className="family-pin-form" onSubmit={onSubmit}>
        <label>
          PIN familiar
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={pinInput}
            onChange={(event) => setPinInput(event.target.value)}
            placeholder="Ex. 1638"
            maxLength={8}
          />
        </label>

        {pinError && <p className="family-pin-error">{pinError}</p>}

        <button type="submit">Entrar a ClasseHub</button>
      </form>

      <div className="family-access-recovery">
        <button
          type="button"
          className="family-access-recovery-toggle"
          onClick={() => setShowAccessEmailForm(!showAccessEmailForm)}
        >
          No recordo el PIN
        </button>

        {showAccessEmailForm && (
          <form className="family-access-email-form" onSubmit={onRequestAccessLink}>
            <label>
              Email familiar
              <input
                type="email"
                value={accessEmail}
                onChange={(event) => setAccessEmail(event.target.value)}
                placeholder="el.teu@email.com"
              />
            </label>

            <button type="submit" disabled={accessEmailSending}>
              {accessEmailSending ? "Enviant..." : "Enviar-me l'enllaç"}
            </button>

            {accessEmailStatus && (
              <p className="family-access-email-status">{accessEmailStatus}</p>
            )}
          </form>
        )}
      </div>

      <div className="family-login-secondary">
        <p>Encara no tens accés?</p>

        <a className="family-register-link" href={signupUrl}>
          Com puc accedir a la classe?
        </a>
      </div>

      <a className="delegate-access-link family-delegate-link" href="/admin">
        Accés delegats
      </a>
    </FamilyAccessCard>
  );
}
