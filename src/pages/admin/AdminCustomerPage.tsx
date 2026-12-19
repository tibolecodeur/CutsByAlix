import { Link, useParams } from "react-router";
import { ButtonAnchor } from "@/components/Button";
import { Card } from "@/components/Card";
import { PageMeta } from "@/components/PageMeta";
import { Section } from "@/components/Section";
import { EmptyMessage, ErrorMessage, LoadingMessage } from "@/components/StatusMessage";
import { formatPhone, mailtoHref } from "@/features/admin/bookings";
import {
  getAdminCustomer,
  type AdminCustomerBooking,
  type AdminCustomerFile,
} from "@/features/admin/customers";
import { AdminError } from "@/features/admin/data";
import { isUuid } from "@/features/booking/data";
import { formatDate } from "@/lib/dates";
import { useAsync } from "@/lib/useAsync";
import { AdminBookingCard } from "@/pages/admin/AdminBookingCard";

/**
 * Fiche d'un client (ADR 0016) : coordonnées, compteurs et historique complet. Comme le détail
 * d'un RDV, l'URL ne contient que l'identifiant technique et le titre de la page reste fixe.
 */
export function AdminCustomerPage() {
  const { id = "" } = useParams();
  const valid = isUuid(id);
  const file = useAsync(valid ? `admin-customer|${id}` : null, () => getAdminCustomer(id));
  const notFound =
    valid &&
    file.status === "error" &&
    file.error instanceof AdminError &&
    file.error.code === "not_found";

  return (
    <>
      <PageMeta title="Fiche client" description="Coordonnées et historique d'un client." />
      <Section>
        <p>
          <Link to="/admin/clients" className="link inline-flex min-h-tap items-center">
            ← Tous les clients
          </Link>
        </p>
        <h1>Fiche client</h1>
      </Section>
      <Section>
        {!valid && (
          <ErrorMessage>
            Ce lien de fiche client n'est pas valide. Retrouve le client dans la liste.
          </ErrorMessage>
        )}
        {notFound && (
          <ErrorMessage>
            Ce client n'existe plus : il a supprimé son compte, ou il a été supprimé après 2 ans
            sans rendez-vous.
          </ErrorMessage>
        )}
        {valid && file.status === "loading" && (
          <LoadingMessage>Chargement de la fiche…</LoadingMessage>
        )}
        {valid && !notFound && file.status === "error" && (
          <ErrorMessage onRetry={file.reload}>
            Impossible de charger la fiche. Vérifie ta connexion, puis réessaie.
          </ErrorMessage>
        )}
        {file.status === "success" && <CustomerFile file={file.data} />}
      </Section>
    </>
  );
}

function CustomerFile({ file }: { file: AdminCustomerFile }) {
  const { customer, bookings } = file;
  const now = new Date();
  // La base renvoie du plus récent au plus ancien : à venir dans l'ordre chronologique.
  const upcoming = bookings
    .filter((b) => b.status === "confirmed" && new Date(b.endsAt) > now)
    .reverse();
  const history = bookings.filter((b) => !upcoming.includes(b));

  return (
    <div className="flex flex-col gap-8">
      <Card as="article">
        <h2 className="text-2xl">
          {customer.firstName} {customer.lastName}
        </h2>
        {customer.phone && <p>{formatPhone(customer.phone)}</p>}
        {customer.email && <p className="[overflow-wrap:anywhere]">{customer.email}</p>}
        <div className="flex flex-col gap-3 sm:flex-row">
          {customer.phone && (
            <>
              <ButtonAnchor href={`tel:${customer.phone}`}>Appeler</ButtonAnchor>
              <ButtonAnchor href={`sms:${customer.phone}`} variant="secondary">
                SMS
              </ButtonAnchor>
            </>
          )}
          {customer.email && (
            // Sans téléphone, l'e-mail devient le seul contact : bouton principal.
            <ButtonAnchor
              href={mailtoHref(customer.email)}
              variant={customer.phone ? "secondary" : "primary"}
            >
              E-mail
            </ButtonAnchor>
          )}
        </div>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          <dt className="text-muted">Client depuis le</dt>
          <dd className="font-semibold">{formatDate(customer.createdAt)}</dd>
          <dt className="text-muted">RDV honorés</dt>
          <dd className="font-semibold">{customer.pastCount}</dd>
          <dt className="text-muted">RDV à venir</dt>
          <dd className="font-semibold">{customer.upcomingCount}</dd>
          <dt className="text-muted">RDV annulés</dt>
          <dd className="font-semibold">{customer.cancelledCount}</dd>
        </dl>
      </Card>

      <BookingList
        id="customer-upcoming"
        title="Rendez-vous à venir"
        bookings={upcoming}
        file={file}
        empty="Aucun rendez-vous à venir."
      />
      <BookingList
        id="customer-history"
        title="Historique"
        bookings={history}
        file={file}
        empty="Aucun rendez-vous passé ou annulé."
      />
    </div>
  );
}

function BookingList({
  id,
  title,
  bookings,
  file,
  empty,
}: {
  id: string;
  title: string;
  bookings: AdminCustomerBooking[];
  file: AdminCustomerFile;
  empty: string;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-2xl">
        {title}
      </h2>
      {bookings.length === 0 ? (
        <EmptyMessage>{empty}</EmptyMessage>
      ) : (
        <ul className="flex flex-col gap-3">
          {bookings.map((booking) => (
            <AdminBookingCard
              key={booking.id}
              booking={{
                ...booking,
                firstName: file.customer.firstName,
                lastName: file.customer.lastName,
              }}
              showDay
              showYear
              hideName
            />
          ))}
        </ul>
      )}
    </section>
  );
}
