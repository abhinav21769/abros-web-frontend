import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Pencil, Trash2, TrendingUp, X } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import Pagination from "../components/ui/Pagination";
import Modal from "../components/ui/Modal";
import FieldError from "../components/ui/FieldError";
import LottieLoader from "../components/ui/LottieLoader";
import { customersApi } from "../api/client";
import useFormRoute from "../hooks/useFormRoute";
import { useToast } from "../context/ToastContext";
import {
  clearFieldError,
  fieldClass,
  hasErrors,
  validateCustomerForm,
} from "../utils/formValidation";
import { formatDlNumbers, parseDlNumbers } from "../utils/dlNumbers";

const emptyForm = {
  name: "",
  address: "",
  contact: "",
  gstin: "",
  dlNos: [""],
};

export default function Customers() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const fetchItems = useCallback(() => {
    setLoading(true);
    const params = { page, limit };
    if (search) params.name = search;

    customersApi
      .list(params)
      .then((res) => {
        setItems(res.data.items);
        setPagination(res.data.pagination);
      })
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, [page, limit, search, toast]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const prepareCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormErrors({});
  };

  const prepareEdit = (item) => {
    const dlNos = parseDlNumbers(item.dlNo);
    setEditing(item);
    setForm({
      name: item.name,
      address: item.address,
      contact: item.contact || "",
      gstin: item.gstin || "",
      dlNos: dlNos.length ? dlNos : [""],
    });
    setFormErrors({});
  };

  // On mobile the form is a page at /customers/new or /customers/:id/edit; the
  // list stays mounted behind it, so its search and paging survive the trip.
  const nav = useFormRoute("/customers", async ([first, second], { close }) => {
    if (first === "new") {
      prepareCreate();
      return;
    }
    if (second !== "edit") return;
    try {
      const res = await customersApi.get(first);
      prepareEdit(res.data);
    } catch (err) {
      toast.error(err.message);
      close();
    }
  });
  const formRouteActive = nav.segments[0] === "new" || nav.segments[1] === "edit";
  // A reloaded /customers/:id/edit has nothing to show until the customer loads.
  const routeFormReady = nav.segments[1] !== "edit" || editing?._id === nav.segments[0];
  const formOpen =
    (nav.isMobile ? formRouteActive : modalOpen || formRouteActive) && routeFormReady;

  const openCreate = () => {
    prepareCreate();
    if (nav.isMobile) nav.open("new");
    else setModalOpen(true);
  };

  const openEdit = (item) => {
    prepareEdit(item);
    if (nav.isMobile) nav.open(`${item._id}/edit`);
    else setModalOpen(true);
  };

  const closeForm = () => {
    setModalOpen(false);
    if (formRouteActive) nav.close();
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setFormErrors((prev) => clearFieldError(prev, name));
  };

  const updateDlNos = (update) => {
    setForm((prev) => ({ ...prev, dlNos: update(prev.dlNos) }));
    setFormErrors((prev) => clearFieldError(prev, "dlNos"));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errors = validateCustomerForm(form);
    setFormErrors(errors);
    if (hasErrors(errors)) {
      toast.error("Please fix the highlighted fields.");
      return;
    }

    setSaving(true);

    const payload = {
      name: form.name,
      address: form.address,
      contact: form.contact || undefined,
      gstin: form.gstin || undefined,
      // Sent even when empty, so removing the last licence is saved.
      dlNo: formatDlNumbers(form.dlNos),
    };

    try {
      const res = editing
        ? await customersApi.update(editing._id, payload)
        : await customersApi.create(payload);
      toast.success(res.message);
      closeForm();
      fetchItems();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!confirm("Delete this customer?")) return;
    try {
      const res = await customersApi.remove(id);
      toast.success(res.message);
      fetchItems();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <>
      <PageHeader
        title="Customers"
        subtitle="Manage medical stores and buyer accounts"
        action={
          <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
            <Link to="/customer-product-sales" className="btn btn-secondary">
              <TrendingUp size={16} /> Sales Analysis
            </Link>
            <button className="btn btn-primary" onClick={openCreate}>
              <Plus size={16} /> Add Customer
            </button>
          </div>
        }
      />

      <div className="card">
        <div className="toolbar">
          <input
            type="text"
            placeholder="Search by name..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>

        {loading ? (
          <div className="loading">
            <LottieLoader message="Loading customers..." compact />
          </div>
        ) : items.length === 0 ? (
          <div className="empty-state">No customers found</div>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Address</th>
                    <th>Contact</th>
                    <th>GSTIN</th>
                    <th>DL No.</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item._id}>
                      <td><strong>{item.name}</strong></td>
                      <td>{item.address}</td>
                      <td>{item.contact || "—"}</td>
                      <td>{item.gstin || "—"}</td>
                      <td>{item.dlNo || "—"}</td>
                      <td>
                        <div className="actions-cell">
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => openEdit(item)}
                            aria-label="Edit"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => handleDelete(item._id)}
                            aria-label="Delete"
                          >
                            <Trash2 size={15} color="var(--danger)" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Pagination
              pagination={pagination}
              page={page}
              onPageChange={setPage}
              limit={limit}
              onLimitChange={(newLimit) => {
                setLimit(newLimit);
                setPage(1);
              }}
              itemLabel="customers"
            />
          </>
        )}
      </div>

      {formOpen && (
        <Modal
          title={editing ? "Edit Customer" : "Add Customer"}
          onClose={closeForm}
          footer={
            <>
              <button className="btn btn-secondary" onClick={closeForm}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={handleSubmit} disabled={saving}>
                {saving ? "Saving..." : editing ? "Update" : "Create"}
              </button>
            </>
          }
        >
          <form onSubmit={handleSubmit} className="form-grid">
            <div className="input-group full-width">
              <label>Store / Customer Name *</label>
              <input
                name="name"
                value={form.name}
                onChange={handleChange}
                className={fieldClass(formErrors, "name")}
              />
              <FieldError message={formErrors.name} />
            </div>
            <div className="input-group full-width">
              <label>Address *</label>
              <textarea
                name="address"
                value={form.address}
                onChange={handleChange}
                className={fieldClass(formErrors, "address")}
              />
              <FieldError message={formErrors.address} />
            </div>
            <div className="input-group">
              <label>Contact</label>
              <input
                name="contact"
                value={form.contact}
                onChange={handleChange}
                placeholder="10-digit mobile"
                className={fieldClass(formErrors, "contact")}
              />
              <FieldError message={formErrors.contact} />
            </div>
            <div className="input-group">
              <label>GSTIN</label>
              <input
                name="gstin"
                value={form.gstin}
                onChange={handleChange}
                placeholder="15-character GSTIN"
                className={fieldClass(formErrors, "gstin")}
              />
              <FieldError message={formErrors.gstin} />
            </div>
            <div className="input-group full-width">
              <label>Drug License No.</label>
              {form.dlNos.map((dlNo, index) => (
                <div key={index} style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                  <input
                    value={dlNo}
                    onChange={(e) =>
                      updateDlNos((list) =>
                        list.map((entry, i) => (i === index ? e.target.value : entry)),
                      )
                    }
                    aria-label={`Drug license number ${index + 1}`}
                    className={fieldClass(formErrors, "dlNos")}
                    style={{ flex: 1, minWidth: 0 }}
                  />
                  {form.dlNos.length > 1 && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => updateDlNos((list) => list.filter((_, i) => i !== index))}
                      aria-label={`Remove drug license number ${index + 1}`}
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>
              ))}
              <FieldError message={formErrors.dlNos} />
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ alignSelf: "flex-start" }}
                onClick={() => updateDlNos((list) => [...list, ""])}
              >
                <Plus size={14} /> Add another D.L. No.
              </button>
            </div>
            {editing && (
              <p className="form-note full-width">
                Changes apply to new bills only. Existing bills keep their old details.
              </p>
            )}
          </form>
        </Modal>
      )}
    </>
  );
}
