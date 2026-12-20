import { useState } from "react";
import { Link } from "react-router";
import { Card } from "@/components/Card";
import { Field } from "@/components/Field";
import { PageMeta } from "@/components/PageMeta";
import { Section } from "@/components/Section";
import { EmptyMessage, ErrorMessage, LoadingMessage } from "@/components/StatusMessage";
import { filterCustomers, getAdminCustomers, type AdminCustomer } from "@/features/admin/customers";
import { formatDate } from "@/lib/dates";
import { useAsync } from "@/lib/useAsync";

/** « 3 RDV honorés · dernier le 10 déc. 2026 », « Aucun RDV honoré » (mots de la fiche). */
function summary(customer: AdminCustomer): string {
  if (customer.pastCount === 0) return "Aucun RDV honoré";
  const last = customer.lastBookingAt ? ` · dernier le ${formatDate(customer.lastBookingAt)}` : "";
  const plural = customer.pastCount > 1 ? "s" : "";
  return `${customer.pastCount} RDV honoré${plural}${last}`;
}

/**
 * Clients d'Alix (ADR 0016) : tous les comptes qui ont rempli leur profil, triés par nom, avec
 * une recherche. Pas de téléphone ni d'e-mail dans la liste : ils ne s'affichent que sur la
 * fiche (même règle que les rendez-vous). La recherche reste dans l'état du composant, jamais
 * dans l'URL : un nom de client ne finit pas dans l'historique du navigateur.
 */
export function AdminCustomersPage() {
  const customers = useAsync("admin-customers", getAdminCustomers);
  const [query, setQuery] = useState("");
  const shown = customers.status === "success" ? filterCustomers(customers.data, query) : [];

  return (
    <>
      <PageMeta title="Clients" description="Les clients et leur historique." />
      <Section>
        <h1>Clients</h1>
        {customers.status === "success" && (
          <p>
            {customers.data.length === 0
              ? "Aucun client pour l'instant."
              : `${customers.data.length} client${customers.data.length > 1 ? "s" : ""}`}
          </p>
        )}
      </Section>
      <Section>
        {customers.status === "loading" && <LoadingMessage>Chargement des clients…</LoadingMessage>}
        {customers.status === "error" && (
          <ErrorMessage onRetry={customers.reload}>
            Impossible de charger les clients. Vérifie ta connexion, puis réessaie.
          </ErrorMessage>
        )}
        {customers.status === "success" && customers.data.length === 0 && (
          <EmptyMessage>
            Les clients apparaissent ici dès qu'ils ont créé leur compte pour réserver.
          </EmptyMessage>
        )}
        {customers.status === "success" && customers.data.length > 0 && (
          <div className="flex flex-col gap-5">
            <Field
              id="customer-search"
              type="search"
              label="Rechercher"
              hint="Prénom, nom, e-mail ou téléphone."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoComplete="off"
              maxLength={100}
            />
            {/* Annoncé par les lecteurs d'écran à chaque frappe. */}
            <p role="status" className="sr-only">
              {query.trim() === "" ? "" : `${shown.length} résultat${shown.length > 1 ? "s" : ""}`}
            </p>
            {shown.length === 0 ? (
              <EmptyMessage>Aucun client ne correspond à « {query.trim()} ».</EmptyMessage>
            ) : (
              <ul className="flex flex-col gap-3">
                {shown.map((customer) => (
                  <Card as="li" key={customer.id}>
                    <Link
                      to={`/admin/clients/${customer.id}`}
                      className="link flex min-h-tap flex-col justify-center"
                    >
                      <span className="text-xl font-bold">
                        {customer.firstName} {customer.lastName}
                      </span>
                    </Link>
                    <p className="text-muted">{summary(customer)}</p>
                    {customer.upcomingCount > 0 && (
                      <p className="font-semibold">{customer.upcomingCount} RDV à venir</p>
                    )}
                  </Card>
                ))}
              </ul>
            )}
          </div>
        )}
      </Section>
    </>
  );
}
