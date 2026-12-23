import { useState } from "react";
import { BrowserRouter, Link, Route, Routes, useNavigate } from "react-router-dom";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import useLeaveGuard from "../../hooks/useLeaveGuard";

// Uses the real router: whether Back can be stopped depends on hearing about it
// before the router does.
function Form() {
  const [text, setText] = useState("");
  const navigate = useNavigate();
  const guard = useLeaveGuard(text !== "", (path) => path.startsWith("/form"));
  return (
    <>
      <input aria-label="Text" value={text} onChange={(e) => setText(e.target.value)} />
      <Link to="/other">Other</Link>
      <button onClick={() => guard.guard(() => navigate(-1))}>Cancel</button>
      <button
        onClick={() => {
          guard.release();
          navigate("/other");
        }}
      >
        Save
      </button>
      {guard.asking && (
        <p role="alert">
          <button onClick={guard.stay}>Stay</button>
          <button onClick={guard.leave}>Leave</button>
        </p>
      )}
    </>
  );
}

const button = (name) => screen.getByRole("button", { name });
const back = () => act(() => window.history.back());

async function openForm(typed = "x") {
  const user = userEvent.setup();
  render(
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Link to="/form">Open</Link>} />
        <Route path="/form" element={<Form />} />
        <Route path="/other" element={<h1>Other page</h1>} />
      </Routes>
    </BrowserRouter>,
  );
  await user.click(screen.getByText("Open"));
  if (typed) await user.type(screen.getByLabelText("Text"), typed);
  return user;
}

describe("useLeaveGuard", () => {
  beforeEach(() => window.history.replaceState(null, "", "/"));

  it("holds Back until the user agrees, and keeps what was typed", async () => {
    const user = await openForm("half a bill");
    await back();
    await screen.findByRole("alert");
    await waitFor(() => expect(window.location.pathname).toBe("/form"));

    await user.click(button("Stay"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText("Text")).toHaveValue("half a bill");

    await back();
    await user.click(await screen.findByRole("button", { name: "Leave" }));
    expect(await screen.findByText("Open")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
  });

  it("holds links to other pages", async () => {
    const user = await openForm();
    await user.click(screen.getByText("Other"));
    expect(window.location.pathname).toBe("/form");

    await user.click(button("Leave"));
    expect(await screen.findByText("Other page")).toBeInTheDocument();
  });

  it("holds the page's own way out", async () => {
    const user = await openForm();
    await user.click(button("Cancel"));
    await user.click(button("Leave"));
    expect(await screen.findByText("Open")).toBeInTheDocument();
  });

  it("does not ask when nothing was changed, or once it is saved", async () => {
    const user = await openForm("");
    await back();
    expect(await screen.findByText("Open")).toBeInTheDocument();

    await user.click(screen.getByText("Open"));
    await user.type(screen.getByLabelText("Text"), "x");
    await user.click(button("Save"));
    expect(await screen.findByText("Other page")).toBeInTheDocument();
  });
});
