import { Lock, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useOutletContext } from "react-router-dom";
import { customersApi, customerServicesApi, invoicesApi, SECTION_LOCKED } from "../api/client";
import EntryForm from "../components/given/EntryForm";
import EntryPanel from "../components/given/EntryPanel";
import GivenYears from "../components/given/GivenYears";
import SectionLock from "../components/given/SectionLock";
import Ask from "../components/ui/Ask";
import RecordList from "../components/ui/RecordList";
import { useCanEdit } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import useMediaQuery, { PHONE_QUERY } from "../hooks/useMediaQuery";
import useRecordList from "../hooks/useRecordList";
import useRecords from "../hooks/useRecords";
import { plural } from "../utils/billList";
import { describeCustomers } from "../utils/customerList";
import { monthKey, monthTitle } from "../utils/dashboardData";
import { formatCalendarDate } from "../utils/dateUtils";
import {
  describeGiven,
  formatGiven,
  GIVEN_SORTS,
  givenIn,
  givenYears,
  groupRows,
  matchesGiven,
  nameKey,
  sumGiven,
} from "../utils/givenList";

const loadCustomers = () => customersApi.listAll();
const loadSales = () => invoicesApi.listAll({ invoiceType: "sale" });

// /customer-services/new or /customer-services/:id/edit.
function readForm([first, second]) {
  if (first === "new") return {};
  return second === "edit" ? { id: first } : null;
}

const whyGone = (form, row) => (row ? "" : "That entry could not be found.");
const countEntries = (rows) => plural(rows.length, "entry", "entries");

/** What entries and headings have in common: their columns. */
function Cells({ day, name, note, remarks, amount }) {
  return (
    <>
      <span className="given-day">{day}</span>
      <span className="lines-name">
        {name}
        {note && <small>{note}</small>}
      </span>
      <span className="given-remarks">{remarks}</span>
      <span className="lines-figure">
        <b>{formatGiven(amount)}</b>
      </span>
    </>
  );
}

function EntryRow({ row, underCustomer }) {
  const date = formatCalendarDate(row.date);
  const remarks = row.remarks || <span className="muted">No remarks</span>;
  return (
    <Cells
      day={!underCustomer && date.slice(0, 2)}
      name={underCustomer ? <span className="given-date">{date}</span> : <b>{row.customerName}</b>}
      note={remarks}
      remarks={remarks}
      amount={row.amount}
    />
  );
}

/** The unlocked page. `onExpired` gets the form that was open when the password ran out. */
function Given({ token, until, kept, onLock, onExpired }) {
  const toast = useToast();
  const phone = useMediaQuery(PHONE_QUERY);
  const canEdit = useCanEdit();
  const dataVersion = useOutletContext()?.dataVersion ?? 0;
  const { key: at } = useLocation();
  const [picked, setPicked] = useState(null);
  const [nameForNew, setNameForNew] = useState("");
  const [deleting, setDeleting] = useState(null);

  // A form belongs to the step of the browser's history that it was opened in.
  const typed = useRef(null);
  const onTyped = useCallback(
    (values) => {
      typed.current = values && { at, values };
    },
    [at],
  );
  const expire = useCallback(() => onExpired(typed.current), [onExpired]);

  useEffect(() => {
    if (!until) return undefined;
    const timer = setTimeout(expire, until - Date.now());
    // The timer stands still while the computer sleeps.
    const check = () => {
      if (Date.now() >= until) expire();
    };
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [until, expire]);

  const loadEntries = useCallback(async () => {
    try {
      return await customerServicesApi.listAll(token);
    } catch (err) {
      if (err.code === SECTION_LOCKED) expire();
      throw err;
    }
  }, [token, expire]);

  const entries = useRecords(loadEntries, dataVersion);
  // Only for the names to suggest, and for what the chosen customer was billed.
  const customers = useRecords(loadCustomers, dataVersion);
  const sales = useRecords(loadSales, dataVersion);

  const every = useMemo(() => describeGiven(entries.items), [entries.items]);
  const all = useMemo(() => givenIn(every, picked), [every, picked]);
  const { rows: billed, line } = useMemo(
    () => describeCustomers(customers.items, sales.items),
    [customers.items, sales.items],
  );
  const names = useMemo(() => {
    const known = [...every, ...billed.map(({ customer }) => ({ customerName: customer.name }))];
    // Of one name in two spellings the one that was given something last is kept.
    return [...groupRows(known, (row) => nameKey(row.customerName)).values()]
      .map(([first]) => first.customerName)
      .sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
  }, [every, billed]);

  const list = useRecordList({
    base: "/customer-services",
    type: "entry",
    all,
    ready: Boolean(entries.items),
    sorts: GIVEN_SORTS,
    matches: matchesGiven,
    readForm,
    whyGone,
  });

  const pick = (next) => {
    setPicked(next);
    list.goTo(1);
  };
  // One from another time can only be shown when the list is not of one month.
  const makeRoomFor = (entry) => {
    if (picked && !picked.months.includes(monthKey(entry.date))) setPicked(null);
  };
  const add = (name) =>
    list.guard(() => {
      setNameForNew(name);
      list.openNew();
    });
  const lock = () =>
    list.guard(() => {
      if (list.form) list.nav.close();
      onLock();
    });

  const remove = async () => {
    const { id } = deleting;
    setDeleting(null);
    try {
      const res = await customerServicesApi.remove(token, id);
      toast.success(res.message);
      list.clearChoice();
      entries.drop(id);
    } catch (err) {
      if (err.code === SECTION_LOCKED) expire();
      else toast.error(err.message);
    }
  };

  const byCustomer = list.sort === "customer";
  const groupOf = byCustomer ? (row) => row.customer : (row) => row.month;
  const groups = groupRows(list.found, groupOf);
  // One month has its name and its sum above the list already.
  const grouped = byCustomer || picked?.months.length !== 1;
  const people = new Set(list.found.map((row) => row.customer)).size;

  const renderHeading = (row, above) => {
    if (!grouped || (above && groupOf(above) === groupOf(row))) return null;
    // It adds up everything the list found, also what is on another page.
    const own = groups.get(groupOf(row));
    return (
      <li className="given-heading">
        <Cells
          name={byCustomer ? row.customerName : monthTitle(row.month)}
          remarks={countEntries(own)}
          amount={sumGiven(own)}
        />
      </li>
    );
  };

  const billsError = customers.error || sales.error;
  const waitingForBills = billsError ? (
    <div role="alert">
      <p className="muted">The bills could not be loaded. {billsError}</p>
      <button
        type="button"
        className="text-btn"
        onClick={() => {
          if (customers.error) customers.retry();
          if (sales.error) sales.retry();
        }}
      >
        Try again
      </button>
    </div>
  ) : (
    !(customers.items && sales.items) && (
      <p className="muted" role="status">
        Loading bills…
      </p>
    )
  );
  // Entries only have a name, so that is all there is to find the customer by.
  const compareWithBills = (row) => {
    if (waitingForBills) return { billsNote: waitingForBills };
    const same = billed.filter(({ customer }) => nameKey(customer.name) === row.customer);
    if (same.length === 1) return { bills: same[0] };
    const who = same.length === 0 ? "No customer has" : "More than one customer has";
    return {
      billsNote: <p className="muted">{who} this name, so there are no bills to compare with.</p>,
    };
  };

  return (
    <RecordList
      list={list}
      className={`given ${byCustomer ? "by-customer" : ""}`}
      title="Customer services"
      actions={
        <div className="given-tools">
          <button type="button" className="btn btn-secondary" aria-label="Lock this page" onClick={lock}>
            <Lock size={16} aria-hidden="true" />
            {!phone && " Lock"}
          </button>
          {canEdit && (
            <button type="button" className="btn btn-secondary" aria-label="Add entry" onClick={() => add("")}>
              <Plus size={16} aria-hidden="true" />
              {!phone && " Add entry"}
            </button>
          )}
        </div>
      }
      noun="entry"
      nouns="entries"
      searchLabel="Search entries"
      searchHint="Customer or remarks"
      tally={countEntries(list.found)}
      waiting={!entries.error && !entries.items}
      error={entries.error}
      onRetry={entries.retry}
      total={
        every.length > 0 ? (
          <section className="lines-total" aria-label="Given in all">
            <div>
              <p className="figure">{formatGiven(sumGiven(list.found))}</p>
              <p className="muted">
                given to {plural(people, "customer")}{" "}
                {picked ? `in ${picked.title}` : `since ${monthTitle(every.at(-1).month)}`}
              </p>
              {picked && (
                <button type="button" className="text-btn" onClick={() => pick(null)}>
                  Show all years
                </button>
              )}
            </div>
            <GivenYears
              years={givenYears(
                every,
                every.filter((row) => matchesGiven(row, list.filters.search)),
              )}
              picked={picked}
              onPick={pick}
            />
          </section>
        ) : (
          !entries.error && !entries.items && <div className="lines-wait" />
        )
      }
      axis={
        <div className="lines-axis" aria-hidden="true">
          <span className="given-first">
            {byCustomer ? "Customer, most given first" : "Date and customer"}
          </span>
          <span className="given-remarks">Remarks</span>
          <span className="lines-figure">Amount</span>
        </div>
      }
      renderHeading={renderHeading}
      renderRow={(row) => <EntryRow row={row} underCustomer={byCustomer} />}
      renderForm={(form, row, { key, ...shared }) => (
        <EntryForm
          key={key}
          row={row}
          name={nameForNew}
          names={names}
          every={every}
          token={token}
          kept={kept?.at === at ? kept.values : undefined}
          onTyped={onTyped}
          onExpired={expire}
          onSaved={(entry) => {
            entries.put(entry);
            makeRoomFor(entry);
            list.finish(entry._id);
          }}
          {...shared}
        />
      )}
      renderPanel={(row, onBack) => (
        <EntryPanel
          key={row.id}
          row={row}
          own={every.filter((entry) => entry.customer === row.customer)}
          line={line}
          {...compareWithBills(row)}
          onOpen={(entry) => {
            makeRoomFor(entry);
            list.open(entry.id);
          }}
          onAgain={() => add(row.customerName)}
          onEdit={() => list.nav.open(`${row.id}/edit`)}
          onDelete={() => setDeleting(row)}
          onBack={onBack}
        />
      )}
    >
      <Ask
        open={Boolean(deleting)}
        title="Delete this entry?"
        yes="Delete entry"
        danger
        onYes={remove}
        onNo={() => setDeleting(null)}
      >
        {deleting &&
          `${formatGiven(deleting.amount)} to ${deleting.customerName} on ${formatCalendarDate(deleting.date)}. `}
        This cannot be undone.
      </Ask>
    </RecordList>
  );
}

/**
 * What was given to customers outside of a bill, behind a password of its own. What
 * the password unlocks is only kept here, so leaving the page locks it again.
 */
export default function CustomerServices() {
  const [unlocked, setUnlocked] = useState(null);
  // The form that was open when the password ran out.
  const [kept, setKept] = useState(null);
  const [expired, setExpired] = useState(false);

  const onLock = useCallback(() => {
    setKept(null);
    setUnlocked(null);
  }, []);
  const onExpired = useCallback((form) => {
    setKept(form);
    setExpired(true);
    setUnlocked(null);
  }, []);

  if (unlocked) {
    return <Given {...unlocked} kept={kept} onLock={onLock} onExpired={onExpired} />;
  }

  const note =
    expired &&
    `The page locked itself after a while. ${
      kept ? "The form you had open is kept until you leave this page." : "Enter the password to go on."
    }`;
  return (
    <SectionLock
      note={note}
      onUnlock={(next) => {
        setExpired(false);
        setUnlocked(next);
      }}
    />
  );
}
