import FamilyAccessCard from "../components/public/FamilyAccessCard";
import { getPublicClassSlug } from "../utils/familyAccess";

export default function FamilySignupPage() {
  return (
    <FamilyAccessCard title="Sol·licita accés a la classe">
      <p className="family-access-intro">
        Per incorporar-te a aquesta classe, posa't en contacte amb el delegat
        o delegada perquè et faciliti l'accés.
      </p>
      <a className="family-register-link" href={`/classe/${getPublicClassSlug()}`}>
        Tornar a la classe
      </a>
    </FamilyAccessCard>
  );
}
