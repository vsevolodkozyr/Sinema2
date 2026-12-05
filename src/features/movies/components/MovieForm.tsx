"use client";

import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxInput,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import { FieldLegend, FieldSet } from "@/components/ui/field";
import { FormField } from "@/components/ui/FormField";
import { Input, inputVariants } from "@/components/ui/input";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import { Textarea } from "@/components/ui/textarea";
import { Calendar as CalendarIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Controller, useForm, type Control } from "react-hook-form";
import { useSWRConfig, type SWRResponse } from "swr";
import type {
  CreateMovieInput,
  IAgeRating,
  MovieEditorData,
} from "@/server/modules/movies/movie.types";
import { useMovieParams } from "../hooks/useMovieParams";
import {
  useGetCountries,
  useGetLanguages,
} from "../hooks/useCountriesLanguages";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { format, parseISO } from "date-fns";
import { cn } from "@/lib/utils";
import { GenreSelect } from "./GenreSelect";
import { toast } from "@/components/ui/toast";
import { insertMovie } from "../movie.actions";

type MovieForm = Omit<CreateMovieInput, "ageRatingId" | "posterUrl" | "trailerUrl"> & {
  ageRatingId: number | null;
  posterUrl: string;
  trailerUrl: string;
};

type OptionsRequest<T> = Pick<
  SWRResponse<T>,
  "data" | "error" | "isLoading" | "isValidating" | "mutate"
>;

function optionFeedback<T>(label: string, request: OptionsRequest<T>) {
  if (!request.data && (request.isLoading || request.isValidating)) {
    return { description: `Loading ${label}…` };
  }
  if (!request.data && request.error) {
    return {
      description: request.error instanceof Error ? request.error.message : `Couldn\u2019t load ${label}.`,
      renderNextToDesc: (
        <Button
          type="button"
          variant="text"
          onClick={() => void request.mutate().catch(() => undefined)}
        >
          Retry
        </Button>
      ),
    };
  }
  return {};
}

function CountryLanguageField({
  control,
  name,
  label,
  request,
  saved = [],
  required = true,
}: {
  control: Control<MovieForm>;
  name: "countryCodes" | "languageCodes";
  label: "Countries" | "Languages";
  saved?: string[];
  required?: boolean;
  request: OptionsRequest<Record<string, { name: string; native: string }>>;
}) {
  const anchor = useComboboxAnchor();
  const rule = label === "Countries" ? "country" : "language";
  const entries = request.data;
  const codes = useMemo(() => {
    if (!entries) return [];
    return [...new Set([...Object.keys(entries), ...saved])].sort((a, b) =>
      (entries[a]?.name ?? a).localeCompare(entries[b]?.name ?? b, "en"),
    );
  }, [entries, saved]);
  const plural = label.toLowerCase();

  return (
    <Controller
      control={control}
      name={name}
      rules={{ required: required && `Select at least one ${rule}.` }}
      render={({ field, fieldState }) => (
        <FormField
          label={label}
          htmlFor={name}
          {...optionFeedback(plural, request)}
          isValidationError={!!entries && fieldState.invalid}
          errorMessage={fieldState.error?.message}
        >
          <Combobox
            multiple
            autoHighlight
            items={codes}
            value={field.value}
            onValueChange={field.onChange}
            disabled={!entries || field.disabled}
            itemToStringLabel={(code) => entries?.[code]?.name ?? code}
            filter={(code, query) => {
              const entry = entries?.[code];
              const search = query.trim().toLowerCase();
              return [code, entry?.name, entry?.native].some((text) =>
                text?.toLowerCase().includes(search),
              );
            }}
          >
            <ComboboxChips ref={anchor}>
              {field.value.map((code) => (
                <ComboboxChip key={code}>
                  {entries?.[code]?.name ?? code}
                </ComboboxChip>
              ))}
              <ComboboxChipsInput
                id={name}
                ref={field.ref}
                onBlur={field.onBlur}
                aria-invalid={!!entries && fieldState.invalid}
                placeholder={`Select ${plural}`}
              />
            </ComboboxChips>
            <ComboboxContent anchor={anchor}>
              <ComboboxEmpty>No {plural} found.</ComboboxEmpty>
              <ComboboxList>
                {(code: string) => (
                  <ComboboxItem key={code} value={code}>
                    {entries?.[code]?.name ?? code}
                    <span className="typo-caption-s text-neutral-300">
                      {code}
                    </span>
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        </FormField>
      )}
    />
  );
}

export function MovieForm({ initial, save = insertMovie }: {
  initial?: MovieEditorData;
  save?: typeof insertMovie;
} = {}) {
  const router = useRouter();
  const submitting = useRef(false);
  const [created, setCreated] = useState(false);
  const { mutate } = useSWRConfig();
  const movieParams = useMovieParams();
  const countries = useGetCountries();
  const languages = useGetLanguages();
  const { data } = movieParams;
  const ageRatings = data?.ageRatings ?? [];
  const missingOptions = data && (!data.genres.length || !data.ageRatings.length);
  const [releaseDateOpen, setReleaseDateOpen] = useState(false);
  const {
    handleSubmit,
    register,
    formState: { errors, isSubmitting, isDirty },
    control,
    setError,
    clearErrors,
  } = useForm<MovieForm>({
    defaultValues: initial ? {
      ...initial.values, posterUrl: initial.values.posterUrl ?? "", trailerUrl: initial.values.trailerUrl ?? "",
    } : {
      releaseDate: format(new Date(), "yyyy-MM-dd"),
      genreIds: [],
      ageRatingId: null,
      countryCodes: [],
      languageCodes: [],
      posterUrl: "",
      trailerUrl: "",
    },
  });

  useEffect(() => {
    if (!initial || !isDirty || created) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    function confirmLink(event: MouseEvent) {
      const link = event.target instanceof Element && event.target.closest("a[href]");
      if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey &&
          !window.confirm("Leave this page and discard your unsaved movie changes?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", confirmLink, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", confirmLink, true);
    };
  }, [created, initial, isDirty]);

  const onSubmit = async (values: MovieForm) => {
    if (submitting.current || created) return;
    clearErrors();

    if (values.ageRatingId === null) {
      setError("ageRatingId", {
        message: "Select an age rating.",
      });
      return;
    }

    const movie: CreateMovieInput = {
      ...values,
      ageRatingId: values.ageRatingId,

      posterUrl: values.posterUrl || null,
      trailerUrl: values.trailerUrl || null,
    };

    if (initial?.values.languageCodes.some(code => !movie.languageCodes.includes(code)) &&
        !window.confirm("Removing language versions cancels their future scheduled screenings and invalidates their tickets. Save these changes?")) return;
    submitting.current = true;
    try {
      const result = await save(movie);
      if (!result.ok) {
        for (const field of Object.keys(movie) as (keyof CreateMovieInput)[]) {
          const message = result.error.fieldErrors?.[field];
          if (message) setError(field, { type: "server", message });
        }
        setError("root.server", { message: result.error.message });
        toast.add({ type: "error", title: result.error.message });
        if (result.error.code === "CONFLICT") void movieParams.mutate().catch(() => undefined);
        submitting.current = false;
        return;
      }
      setCreated(true);
      toast.add({ type: "success", title: initial ? "Movie updated." : "Movie created." });
      void mutate(key => Array.isArray(key) && key[0] === "movie-cards", undefined, { revalidate: true })
        .catch(() => undefined);
      router.replace("/admin/movies");
    } catch {
      submitting.current = false;
      const message = "Could not confirm the save. Check the movie list before trying again.";
      setError("root.server", { message });
      toast.add({ type: "error", title: message });
    }
  };

  return (
    <form
      onSubmit={(event) => handleSubmit(onSubmit)(event)}
      aria-busy={isSubmitting}
      aria-labelledby="movie-form-title"
      className="mx-auto flex w-full max-w-4xl flex-col gap-7 px-4 py-8 sm:gap-9 sm:px-8 sm:py-12"
    >
      <h1
        id="movie-form-title"
        className="font-manrope text-3xl font-bold sm:typo-display-s"
      >
        {initial ? "Edit movie" : "Add a movie"}
      </h1>

      <FieldSet disabled={isSubmitting || created} className="grid min-w-0 items-start gap-x-6 gap-y-3 md:grid-cols-[2fr_1.5fr_1fr]">
        <FieldLegend className="mb-5 w-full border-b border-neutral-700 pb-2 typo-label-m text-primary-500">
          Movie details
        </FieldLegend>
        <FormField
          label="Title"
          htmlFor="title"
          errorMessage={errors.title?.message}
          isValidationError={!!errors.title}
        >
          <InputGroup hSize="56" aria-invalid={!!errors.title}>
            <InputGroupInput
              id="title"
              type="text"
              placeholder="Enter movie title"
              aria-required="true"
              aria-invalid={!!errors.title}
              {...register("title", { required: "Title is required" })}
            />
          </InputGroup>
        </FormField>
        <Controller
          control={control}
          name="releaseDate"
          rules={{ required: "Select a release date." }}
          render={({ field, fieldState }) => {
            const selectedDate = field.value
              ? parseISO(field.value)
              : undefined;

            return (
              <FormField
                label="Release date"
                htmlFor={field.name}
                isValidationError={fieldState.invalid}
                errorMessage={fieldState.error?.message}
              >
                <Popover
                  open={releaseDateOpen}
                  onOpenChange={setReleaseDateOpen}
                >
                  <PopoverTrigger
                    type="button"
                    id={field.name}
                    ref={field.ref}
                    onBlur={field.onBlur}
                    disabled={field.disabled}
                    aria-invalid={fieldState.invalid}
                    className={cn(
                      inputVariants({ hSize: "56" }),
                      "flex items-center justify-between gap-2 text-left text-sm",
                      !selectedDate && "text-neutral-300",
                    )}
                  >
                    {selectedDate ? format(selectedDate, "PPP") : "Pick a date"}
                    <CalendarIcon
                      aria-hidden="true"
                      className="size-4 text-primary-500"
                    />
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-auto p-0">
                    <Calendar
                      mode="single"
                      autoFocus
                      defaultMonth={selectedDate}
                      selected={selectedDate}
                      onSelect={(day) => {
                        field.onChange(day ? format(day, "yyyy-MM-dd") : "");
                        setReleaseDateOpen(false);
                      }}
                    />
                  </PopoverContent>
                </Popover>
              </FormField>
            );
          }}
        />
        <FormField
          label="Duration (minutes)"
          htmlFor="durationMinutes"
          isValidationError={!!errors.durationMinutes}
          errorMessage={errors.durationMinutes?.message}
        >
          <Input
            id="durationMinutes"
            type="number"
            hSize="56"
            min={1}
            max={600}
            step={1}
            aria-required="true"
            aria-invalid={!!errors.durationMinutes}
            {...register("durationMinutes", {
              valueAsNumber: true,
              required: "Enter the movie duration.",
              min: { value: 1, message: "Duration must be at least 1 minute." },
              max: {
                value: 600,
                message: "Duration must be 600 minutes or less.",
              },
              validate: (value) =>
                Number.isInteger(value) || "Enter whole minutes.",
            })}
          />
        </FormField>
        <div className="col-span-full">
          <FormField
            label="Description"
            htmlFor="description"
            errorMessage={errors.description?.message}
            isValidationError={!!errors.description}
          >
            <Textarea
              id="description"
              aria-required="true"
              aria-invalid={!!errors.description}
              className="min-h-28"
              placeholder="Enter movie description"
              {...register("description", {
                required: "Description is required",
              })}
            />
          </FormField>
        </div>
      </FieldSet>

      <FieldSet disabled={isSubmitting || created} className="grid min-w-0 items-start gap-x-6 gap-y-3 sm:grid-cols-2">
        <FieldLegend className="mb-5 w-full border-b border-neutral-700 pb-2 typo-label-m text-primary-500">
          Classification and origin
        </FieldLegend>
        <Controller
          control={control}
          name="genreIds"
          rules={{ required: "Select at least one genre." }}
          render={({ field, fieldState }) => (
            <FormField
              label="Genres"
              htmlFor={field.name}
              {...optionFeedback("genres", movieParams)}
              isValidationError={!!data && fieldState.invalid}
              errorMessage={fieldState.error?.message}
            >
              <GenreSelect
                genres={data?.genres}
                field={field}
                fieldState={fieldState}
              />
            </FormField>
          )}
        />
        <Controller
          control={control}
          name="ageRatingId"
          rules={{ required: "Select an age rating." }}
          render={({ field, fieldState }) => (
            <FormField
              label="Age rating"
              htmlFor={field.name}
              {...optionFeedback("age ratings", movieParams)}
              isValidationError={!!data && fieldState.invalid}
              errorMessage={fieldState.error?.message}
            >
              <Combobox
                autoHighlight
                items={ageRatings}
                disabled={!data || field.disabled}
                value={
                  ageRatings.find((rating) => rating.id === field.value) ?? null
                }
                onValueChange={(rating) => field.onChange(rating?.id ?? null)}
                itemToStringLabel={(rating) => rating.code}
                isItemEqualToValue={(item, value) => item.id === value.id}
              >
                <ComboboxInput
                  id={field.name}
                  ref={field.ref}
                  onBlur={field.onBlur}
                  aria-invalid={!!data && fieldState.invalid}
                  placeholder="Select an age rating"
                  showClear
                />
                <ComboboxContent>
                  <ComboboxEmpty>No age ratings found.</ComboboxEmpty>
                  <ComboboxList>
                    {(rating: IAgeRating) => (
                      <ComboboxItem key={rating.id} value={rating}>
                        {rating.code}
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
            </FormField>
          )}
        />

        <CountryLanguageField
          control={control}
          name="countryCodes"
          label="Countries"
          saved={initial?.values.countryCodes}
          request={countries}
        />
        <CountryLanguageField
          control={control}
          name="languageCodes"
          label="Languages"
          required={!initial?.versions.length || initial.versions.some(v => v.active)}
          saved={initial?.versions.map(v => v.code)}
          request={languages}
        />
        {initial?.versions.some(v => !v.active) && <p className="text-sm text-neutral-300 sm:col-span-2">
          Previously inactive versions (select to reactivate): {initial.versions.filter(v => !v.active).map(v => languages.data?.[v.code]?.name ?? v.code).join(", ")}
        </p>}
      </FieldSet>

      <FieldSet disabled={isSubmitting || created} className="grid min-w-0 items-start gap-x-6 gap-y-3 sm:grid-cols-2">
        <FieldLegend className="mb-5 w-full border-b border-neutral-700 pb-2 typo-label-m text-primary-500">
          Media links
        </FieldLegend>
        <FormField label="Poster URL" htmlFor="posterUrl" isValidationError={!!errors.posterUrl} errorMessage={errors.posterUrl?.message}>
          <Input
            id="posterUrl"
            aria-invalid={!!errors.posterUrl}
            type="url"
            hSize="56"
            {...register("posterUrl")}
          />
        </FormField>
        <FormField label="Trailer URL" htmlFor="trailerUrl" isValidationError={!!errors.trailerUrl} errorMessage={errors.trailerUrl?.message}>
          <Input
            id="trailerUrl"
            aria-invalid={!!errors.trailerUrl}
            type="url"
            hSize="56"
            {...register("trailerUrl")}
          />
        </FormField>
      </FieldSet>

      <div className="flex flex-col gap-3 border-t border-neutral-700 pt-5 sm:items-end">
        {missingOptions && <p role="status">A genre and an age rating must be available before adding a movie.</p>}
        {errors.root?.server?.message && (
          <p role="alert" className="typo-label-s text-error-500">
            {errors.root.server.message}
          </p>
        )}

        <Button
          type="submit"
          size="xl-2"
          className="w-full sm:w-auto sm:min-w-40"
          disabled={isSubmitting || created || !data || missingOptions || (!initial && (!countries.data || !languages.data))}
        >
          {created ? "Saved" : isSubmitting ? "Saving…" : initial ? "Save changes" : "Create movie"}
        </Button>
      </div>
    </form>
  );
}
