export default function FamilyAccessCard({ title, children }) {
  return (
    <main className="family-access-page">
      <section className="family-access-card">
        <div className="family-access-logo-row">
          <img src="/icons/logo-base.png" alt="ClasseHub" />
        </div>

        <h1>{title}</h1>
        {children}
      </section>
    </main>
  );
}
