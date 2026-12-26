import React, { useRef } from 'react';
import {
  Archive,
  BookmarkPlus,
  Download,
  FileDown,
  FileJson,
  ShieldCheck,
  Upload
} from 'lucide-react';
import {
  ProcessingStats,
  ScanOptions,
  ScanPresetId
} from '../../engine/types.js';
import { Translations } from '../i18n.js';

export interface CustomPresetItem {
  id: string;
  name: string;
  options: Partial<ScanOptions>;
}

interface InspectorPanelProps {
  t: Translations;
  options: ScanOptions;
  activePreset: ScanPresetId | string | null;
  customPresets: CustomPresetItem[];
  stats: ProcessingStats | null;
  pageCount: number;
  onChangeOptions: (patch: Partial<ScanOptions>) => void;
  onApplyPreset: (preset: ScanPresetId) => void;
  onApplyCustomPreset: (preset: CustomPresetItem) => void;
  onSaveCustomPreset: () => void;
  onExportPng: () => void;
  onExportJpg: () => void;
  onExportAllPdf: () => void;
  onExportAllZip: () => void;
  zipFormat: 'png' | 'jpeg';
  zipIncludeCompare: boolean;
  onChangeZipFormat: (fmt: 'png' | 'jpeg') => void;
  onChangeZipIncludeCompare: (include: boolean) => void;
  onExportRecipe: () => void;
  onImportRecipe: (file: File) => void;
}

interface SwitchRowProps {
  label: string;
  checked: boolean;
  swatchColor?: string;
  vermilion?: boolean;
  onChange: (next: boolean) => void;
}

const SwitchRow: React.FC<SwitchRowProps> = ({
  label,
  checked,
  swatchColor,
  vermilion,
  onChange
}) => (
  <div className="toggle-row">
    <label className="toggle-label" onClick={() => onChange(!checked)}>
      {swatchColor && (
        <span
          className="ink-swatch"
          style={{ background: swatchColor }}
        />
      )}
      <span>{label}</span>
    </label>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`switch-track ${checked ? 'on' : ''} ${vermilion ? 'vermilion' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="switch-thumb" />
    </button>
  </div>
);

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  displayValue: string;
  onChange: (val: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  step,
  displayValue,
  onChange
}) => (
  <div className="slider-row">
    <div className="slider-head">
      <span>{label}</span>
      <span className="mono">{displayValue}</span>
    </div>
    <input
      type="range"
      className="archival-range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  </div>
);

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  t,
  options,
  activePreset,
  customPresets,
  stats,
  pageCount,
  onChangeOptions,
  onApplyPreset,
  onApplyCustomPreset,
  onSaveCustomPreset,
  onExportPng,
  onExportJpg,
  onExportAllPdf,
  onExportAllZip,
  zipFormat,
  zipIncludeCompare,
  onChangeZipFormat,
  onChangeZipIncludeCompare,
  onExportRecipe,
  onImportRecipe
}) => {
  const recipeInputRef = useRef<HTMLInputElement | null>(null);
  const sealCount = stats?.sealRegions.length ?? 0;

  return (
    <aside className="inspector-panel">
      <div className="inspector-scroll">
        {/* 1. Archival Presets */}
        <section className="inspector-section">
          <div className="section-heading">
            <span>{t.presetsHeading}</span>
            <button
              type="button"
              className="mini-icon-btn"
              title={t.saveCustomPreset}
              onClick={onSaveCustomPreset}
            >
              <BookmarkPlus size={13} />
            </button>
          </div>

          <div className="preset-grid">
            {(
              [
                ['exam', t.presetExam],
                ['contract', t.presetContract],
                ['notes', t.presetNotes],
                ['bw', t.presetBw]
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`preset-btn ${activePreset === id ? 'active' : ''}`}
                onClick={() => onApplyPreset(id)}
              >
                {label}
              </button>
            ))}
            {customPresets.map((cp) => (
              <button
                key={cp.id}
                type="button"
                className={`preset-btn ${activePreset === cp.id ? 'active' : ''}`}
                onClick={() => onApplyCustomPreset(cp)}
              >
                {cp.name}
              </button>
            ))}
          </div>
        </section>

        {/* 2. Color-Space Handwriting Channels */}
        <section className="inspector-section">
          <div className="section-heading">
            <span>{t.inkHeading}</span>
          </div>

          <SwitchRow
            label={t.eraseBlue}
            checked={options.eraseBlue}
            swatchColor="#1D4ED8"
            onChange={(eraseBlue) => onChangeOptions({ eraseBlue })}
          />
          {options.eraseBlue && (
            <SliderRow
              label={t.blueSens}
              value={options.blueSensitivity}
              min={0.15}
              max={1}
              step={0.02}
              displayValue={`${Math.round(options.blueSensitivity * 100)}%`}
              onChange={(blueSensitivity) => onChangeOptions({ blueSensitivity })}
            />
          )}

          <SwitchRow
            label={t.eraseRed}
            checked={options.eraseRed}
            swatchColor="#DC2626"
            onChange={(eraseRed) => onChangeOptions({ eraseRed })}
          />
          {options.eraseRed && (
            <SliderRow
              label={t.redSens}
              value={options.redSensitivity}
              min={0.15}
              max={1}
              step={0.02}
              displayValue={`${Math.round(options.redSensitivity * 100)}%`}
              onChange={(redSensitivity) => onChangeOptions({ redSensitivity })}
            />
          )}

          <SwitchRow
            label={t.erasePencil}
            checked={options.erasePencil}
            swatchColor="#8A8A8E"
            onChange={(erasePencil) => onChangeOptions({ erasePencil })}
          />
          {options.erasePencil && (
            <SliderRow
              label={t.pencilCutoff}
              value={options.pencilCutoff}
              min={115}
              max={230}
              step={2}
              displayValue={String(options.pencilCutoff)}
              onChange={(pencilCutoff) => onChangeOptions({ pencilCutoff })}
            />
          )}

          <SliderRow
            label={t.inkThreshold}
            value={options.inkThreshold}
            min={70}
            max={200}
            step={2}
            displayValue={String(options.inkThreshold)}
            onChange={(inkThreshold) => onChangeOptions({ inkThreshold })}
          />
        </section>

        {/* 3. Red Official Seal Protection Channel */}
        <section className="inspector-section">
          <div className="section-heading">
            <span>{t.sealHeading}</span>
            <ShieldCheck size={13} style={{ color: 'var(--accent)' }} />
          </div>

          <SwitchRow
            label={t.protectRedSeal}
            checked={options.protectRedSeal}
            vermilion
            onChange={(protectRedSeal) => onChangeOptions({ protectRedSeal })}
          />

          {options.protectRedSeal && (
            <SliderRow
              label={t.sealBoost}
              value={options.sealBoost}
              min={0}
              max={1}
              step={0.05}
              displayValue={`${Math.round(options.sealBoost * 100)}%`}
              onChange={(sealBoost) => onChangeOptions({ sealBoost })}
            />
          )}

          <div className={`seal-status-box ${sealCount > 0 ? 'detected' : ''}`}>
            <span
              className="seal-dot"
              style={{
                opacity: sealCount > 0 ? 1 : 0.25
              }}
            />
            <span>
              {sealCount > 0
                ? t.sealDetectedBadge.replace('{n}', String(sealCount))
                : t.sealNoneBadge}
            </span>
          </div>
        </section>

        {/* 4. Paper & Illumination Normalization */}
        <section className="inspector-section">
          <div className="section-heading">
            <span>{t.paperHeading}</span>
          </div>

          <SwitchRow
            label={t.removeShadow}
            checked={options.removeShadow}
            onChange={(removeShadow) => onChangeOptions({ removeShadow })}
          />

          {options.removeShadow && (
            <>
              <SliderRow
                label={t.shadowStrength}
                value={options.shadowStrength}
                min={0}
                max={1}
                step={0.02}
                displayValue={`${Math.round(options.shadowStrength * 100)}%`}
                onChange={(shadowStrength) => onChangeOptions({ shadowStrength })}
              />
              <SliderRow
                label={t.paperWhiten}
                value={options.paperWhiten}
                min={0}
                max={1}
                step={0.02}
                displayValue={`${Math.round(options.paperWhiten * 100)}%`}
                onChange={(paperWhiten) => onChangeOptions({ paperWhiten })}
              />
            </>
          )}

          <SliderRow
            label={t.crispness}
            value={options.crispness}
            min={0}
            max={1}
            step={0.02}
            displayValue={`${Math.round(options.crispness * 100)}%`}
            onChange={(crispness) => onChangeOptions({ crispness })}
          />

          <SwitchRow
            label={t.monochrome}
            checked={options.monochrome}
            onChange={(monochrome) => onChangeOptions({ monochrome })}
          />
        </section>

        {/* 5. Local Export & Recipe JSON */}
        <section className="inspector-section">
          <div className="section-heading">
            <span>{t.exportHeading}</span>
          </div>

          <div className="export-grid">
            <button
              type="button"
              className="primary-cta export-full"
              disabled={pageCount === 0}
              onClick={onExportAllPdf}
            >
              <FileDown size={14} />
              <span>
                {t.exportAllPdf} ({pageCount})
              </span>
            </button>

            <button
              type="button"
              className="secondary-btn export-full"
              disabled={pageCount === 0}
              onClick={onExportAllZip}
              data-testid="inspector-export-zip-btn"
            >
              <Archive size={13} />
              <span>
                {t.exportAllZip} ({pageCount})
              </span>
            </button>

            <div className="zip-options-row export-full" data-testid="zip-export-options">
              <div className="segmented" aria-label={t.exportZipFormat}>
                <button
                  type="button"
                  className={`seg-btn mono ${zipFormat === 'png' ? 'active' : ''}`}
                  onClick={() => onChangeZipFormat('png')}
                >
                  PNG
                </button>
                <button
                  type="button"
                  className={`seg-btn mono ${zipFormat === 'jpeg' ? 'active' : ''}`}
                  onClick={() => onChangeZipFormat('jpeg')}
                >
                  JPG
                </button>
              </div>
              <label className="zip-compare-toggle">
                <input
                  type="checkbox"
                  checked={zipIncludeCompare}
                  onChange={(e) => onChangeZipIncludeCompare(e.target.checked)}
                  data-testid="zip-compare-checkbox"
                />
                <span>{t.exportZipIncludeCompare}</span>
              </label>
            </div>

            <button
              type="button"
              className="secondary-btn"
              disabled={pageCount === 0}
              onClick={onExportPng}
            >
              <Download size={12} />
              <span>{t.exportCurrentPng}</span>
            </button>

            <button
              type="button"
              className="secondary-btn"
              disabled={pageCount === 0}
              onClick={onExportJpg}
            >
              <Download size={12} />
              <span>{t.exportCurrentJpg}</span>
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={onExportRecipe}
            >
              <FileJson size={12} />
              <span>{t.exportRecipe}</span>
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={() => recipeInputRef.current?.click()}
            >
              <Upload size={12} />
              <span>{t.importRecipe}</span>
            </button>

            <input
              ref={recipeInputRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onImportRecipe(file);
                  e.target.value = '';
                }
              }}
            />
          </div>
        </section>
      </div>
    </aside>
  );
};
