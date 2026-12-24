import { Combobox, type Props } from "./Combobox";

const COUNTRIES = [
  { value: "au", label: "Australia" },
  { value: "at", label: "Austria" },
  { value: "bd", label: "Bangladesh" },
  { value: "be", label: "Belgium" },
  { value: "br", label: "Brazil" },
  { value: "ca", label: "Canada" },
  { value: "cn", label: "China" },
  { value: "fr", label: "France" },
  { value: "de", label: "Germany" },
  { value: "in", label: "India" },
  { value: "it", label: "Italy" },
  { value: "jp", label: "Japan" },
  { value: "mx", label: "Mexico" },
  { value: "nl", label: "Netherlands" },
  { value: "pt", label: "Portugal" },
  { value: "vc", label: "Saint Vincent and the Grenadines" },
  { value: "es", label: "Spain" },
  { value: "gb", label: "United Kingdom" },
  { value: "us", label: "United States" },
  { value: "vn", label: "Vietnam" },
];

export default function Demo(props: Partial<Props>) {
  return (
    <div className="ds-combobox-demo">
      <Combobox
        label="Country of origin"
        options={COUNTRIES}
        placeholder="Search countries"
        help="Where the product was made. Customs forms print this."
        emptyMessage="No country matches"
        {...props}
      />
    </div>
  );
}
