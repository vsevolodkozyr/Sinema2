"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { ScheduleChoices, Screening } from "@/shared/contracts/schedule";
import { localTime, resolveLocal } from "@/shared/screening-time";
import { languageName } from "@/shared/movie-code-directory";
import { changeScreening, saveScreening } from "../admin.actions";
import { Field, Select, FormError, panelClass, fieldsClass } from "./AdminFields";
import { useScheduleMutation } from "./useScheduleMutation";

export function ScreeningForm({ options, show }: { options: ScheduleChoices; show: Screening | null }) {
  const initialHall = options.halls.find((v) => v.id === show?.hallId),
    initialLanguage = options.languages.find((v) => v.id === show?.languageId);
  const initialCinema = options.cinemas.find((v) => v.id === initialHall?.cinemaId);
  const [cinemaId, setCinema] = useState(initialCinema?.id ?? 0),
    [hallId, setHall] = useState(initialHall?.id ?? 0);
  const [movieId, setMovie] = useState(initialLanguage?.movieId ?? 0),
    [languageId, setLanguage] = useState(initialLanguage?.id ?? 0);
  const [start, setStart] = useState(
    show && initialCinema ? localTime(show.startsAt, initialCinema.timezone) : "",
  );
  const { pending, error, submit, router } = useScheduleMutation();
  const cinema = options.cinemas.find((c) => c.id === cinemaId),
    language = options.languages.find((v) => v.id === languageId);
  const movies = [
    ...new Map(
      options.languages.filter((v) => v.active || v.id === show?.languageId).map((v) => [v.movieId, v]),
    ).values(),
  ];
  const editable = !show || (show.status === "Scheduled" && show.future && !show.tickets);
  let preview = "",
    timeError = "";
  if (start && cinema && language && editable) {
    try {
      const utc = resolveLocal(start, cinema.timezone);
      preview = localTime(new Date(Date.parse(utc) + language.duration * 60000).toISOString(), cinema.timezone)
        .replace("T", " ")
        .slice(0, 16);
    } catch (e) {
      timeError = e instanceof Error ? e.message : "Invalid local time.";
    }
  }
  function change(operation: "cancel" | "delete" | "complete") {
    if (!show) return;
    const message = {
      delete: "Delete this screening and all its tariffs?",
      complete: "Mark this ended screening as Completed?",
      cancel: `Cancel this screening with ${show.bookings} bookings and ${show.tickets} tickets? Pending bookings will be cancelled and all valid tickets invalidated. Paid records will be retained.`,
    };
    if (!window.confirm(message[operation])) return;
    void submit(
      () => changeScreening(show.id, show.revision, operation),
      "Schedule updated.",
      () => {
        if (operation === "delete") router.push("/admin/showtimes");
      },
    );
  }
  return (
    <section className={panelClass}>
      {show && (
        <p>
          {show.status} · {show.bookings} bookings · {show.tickets} tickets
        </p>
      )}
      {!movies.length && (
        <p>No active movie languages. Enable a language in the movie editor before scheduling.</p>
      )}
      {!options.cinemas.some((c) => c.active) && !show && <p>Add or activate a cinema in Cinemas and halls.</p>}
      {cinema && editable && !options.halls.some((h) => h.active && h.cinemaId === cinema.id) && (
        <p>This cinema has no active halls.</p>
      )}
      {show && !editable && (
        <p>
          {show.tickets
            ? "Ticket history fixes the hall, language and start time."
            : "This screening is closed for slot changes."}
        </p>
      )}
      <form
        className="grid gap-4"
        aria-busy={pending}
        onSubmit={(e) => {
          e.preventDefault();
          if (!cinema || !language || !editable || timeError) return;
          void submit(
            () =>
              saveScreening(show?.id ?? null, show?.revision ?? "", {
                cinemaId,
                movieId,
                hallId,
                languageId,
                localStart: start,
                timezone: cinema.timezone,
                duration: language.duration,
              }),
            "Screening saved.",
            (id) => {
              if (!show) router.push(`/admin/showtimes/${id}/edit`);
            },
          );
        }}
      >
        <fieldset disabled={pending || !editable} className={fieldsClass}>
          <Field label="Movie">
            <Select
              required
              value={movieId || ""}
              onChange={(e) => {
                setMovie(Number(e.target.value));
                setLanguage(0);
              }}
            >
              <option value="">Choose movie</option>
              {movies.map((m) => (
                <option value={m.movieId} key={m.movieId}>
                  {m.title} ({m.year}, {m.duration} min)
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Language version">
            <Select required value={languageId || ""} onChange={(e) => setLanguage(Number(e.target.value))}>
              <option value="">Choose language</option>
              {options.languages
                .filter((l) => l.movieId === movieId && (l.active || l.id === show?.languageId))
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {languageName(l.code)}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Cinema">
            <Select
              required
              value={cinemaId || ""}
              onChange={(e) => {
                setCinema(Number(e.target.value));
                setHall(0);
              }}
            >
              <option value="">Choose cinema</option>
              {options.cinemas
                .filter((c) => c.active || c.id === initialCinema?.id)
                .map((c) => (
                  <option value={c.id} key={c.id}>
                    {c.location} · {c.name} · {c.address}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Hall and format">
            <Select required value={hallId || ""} onChange={(e) => setHall(Number(e.target.value))}>
              <option value="">Choose hall</option>
              {options.halls
                .filter((h) => h.cinemaId === cinemaId && (h.active || h.id === show?.hallId))
                .map((h) => (
                  <option value={h.id} key={h.id}>
                    {h.name} · {h.screen}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label={`Local start${cinema ? " · " + cinema.timezone : ""}`}>
            <Input
              type="datetime-local"
              step="0.001"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              required
            />
          </Field>
        </fieldset>
        {preview && (
          <p>
            Ends {preview} · {cinema?.timezone} · {language?.duration} min
          </p>
        )}
        {!editable && show && initialCinema && (
          <p>
            Ends {localTime(show.endsAt, initialCinema.timezone).replace("T", " ").slice(0, 16)} ·{" "}
            {initialCinema.timezone}
          </p>
        )}
        {show && hallId && hallId !== show.hallId ? (
          <p>Review tariffs after moving halls. Only types with active seats in the new hall can be sold.</p>
        ) : null}
        {timeError && <p role="alert">{timeError}</p>}
        {editable && (
          <Button
            type="submit"
            className="justify-self-start"
            disabled={pending || !hallId || !language || !start || !!timeError}
          >
            {pending ? "Working…" : show ? "Save slot" : "Create screening and set tariffs"}
          </Button>
        )}
      </form>
      {show?.status === "Scheduled" && (
        <div className="flex flex-wrap gap-3">
          {show.future && (
            <Button variant="outline" disabled={pending} onClick={() => change("cancel")}>
              Cancel screening
            </Button>
          )}
          {show.future && !show.bookings && (
            <Button variant="outline" disabled={pending} onClick={() => change("delete")}>
              Delete screening
            </Button>
          )}
          {show.ended && (
            <Button variant="outline" disabled={pending} onClick={() => change("complete")}>
              Mark completed
            </Button>
          )}
        </div>
      )}
      <FormError message={error} />
    </section>
  );
}
