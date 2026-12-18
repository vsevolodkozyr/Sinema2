import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import { IGenre } from "@/server/modules/movies/movie.types";
import { ControllerFieldState, ControllerRenderProps } from "react-hook-form";

interface GenreSelectProps {
  genres?: IGenre[];
  field: Pick<ControllerRenderProps, "name" | "ref" | "onBlur" | "disabled"> & {
    value: number[];
    onChange: (ids: number[]) => void;
  };
  fieldState: ControllerFieldState;
}

export function GenreSelect({
  genres,
  field: { value, onChange, onBlur, name, disabled, ref: inputRef },
  fieldState,
}: GenreSelectProps) {
  const genreAnchor = useComboboxAnchor();
  const genreIds = genres?.map((genre) => genre.id) ?? [];

  return (
    <Combobox
      multiple
      autoHighlight
      items={genreIds}
      itemToStringLabel={(id) => genres?.find(genre => genre.id === id)?.name ?? "Unavailable genre"}
      disabled={!genres || disabled}
      value={value}
      onValueChange={onChange}
    >
      <ComboboxChips ref={genreAnchor}>
        {value.map((genreId: number) => (
          <ComboboxChip
            key={genreId}
          >
            {genres?.find((genre) => genre.id === genreId)?.name ?? "Unavailable genre"}
          </ComboboxChip>
        ))}
        <ComboboxChipsInput
          id={name}
          ref={inputRef}
          onBlur={onBlur}
          aria-invalid={!!genres && fieldState.invalid}
          placeholder="Select genres"
        />
      </ComboboxChips>
      <ComboboxContent anchor={genreAnchor}>
        <ComboboxEmpty>No genres found.</ComboboxEmpty>
        <ComboboxList>
          {(genreId: number) => (
            <ComboboxItem
              key={genreId}
              value={genreId}
            >
              {genres?.find((genre) => genre.id === genreId)?.name ?? "Unavailable genre"}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
