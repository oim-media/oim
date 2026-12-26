/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.graphics.toColorInt
import media.oim.sdk.crypto.OimCanonicalizerAndVerifier
import media.oim.sdk.model.OimLoadedAsset
import media.oim.sdk.model.ReeditPermission
import media.oim.sdk.model.SecurityStatus
import media.oim.viewer.R
import media.oim.viewer.ui.OimStudioUiState
import media.oim.viewer.ui.languageLabel
import media.oim.viewer.ui.paletteLabel
import media.oim.viewer.ui.paletteSwatch
import media.oim.viewer.ui.theme.sectionTitle

internal fun swatchColor(hex: String): Color = runCatching { Color(hex.toColorInt()) }.getOrDefault(Color.Transparent)

/** The palettes by their colours and the languages by their names. Every pick shows on the work at once. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun LookPanel(
    palettes: Map<String, Map<String, String>>,
    palette: String?,
    onSelectPalette: (String) -> Unit,
    languages: List<String>,
    language: String,
    onSelectLanguage: (String) -> Unit
) {
    val ink = MaterialTheme.colorScheme.onSurface
    Column(
        verticalArrangement = Arrangement.spacedBy(12.dp),
        modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(bottom = 20.dp)
    ) {
        if (palettes.isNotEmpty()) {
            PanelTitle(R.string.colors)
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
                palettes.forEach { (name, roles) ->
                    val selected = name == palette
                    Column(
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier
                            .width(148.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .selectable(selected, role = Role.RadioButton) { onSelectPalette(name) }
                            .testTag("palette_chip_$name")
                    ) {
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .height(52.dp)
                                .clip(RoundedCornerShape(14.dp))
                                .border(2.dp, if (selected) ink else ink.copy(alpha = 0.2f), RoundedCornerShape(14.dp))
                        ) {
                            paletteSwatch(roles).forEachIndexed { i, hex ->
                                Box(Modifier.weight(3f - i).fillMaxHeight().background(swatchColor(hex)))
                            }
                        }
                        Text(
                            paletteLabel(name),
                            style = MaterialTheme.typography.bodyLarge.copy(fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal),
                            color = if (selected) ink else MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.padding(start = 2.dp, bottom = 4.dp)
                        )
                    }
                }
            }
        }
        if (languages.isNotEmpty()) {
            PanelTitle(R.string.language)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                languages.forEach { tag ->
                    val selected = tag.equals(language, ignoreCase = true)
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .clip(RoundedCornerShape(14.dp))
                            .background(if (selected) ink else MaterialTheme.colorScheme.surfaceContainerHighest)
                            .selectable(selected, role = Role.RadioButton) { onSelectLanguage(tag) }
                            .heightIn(min = 48.dp)
                            .padding(horizontal = 16.dp)
                            .testTag("lang_chip_$tag")
                    ) {
                        Text(
                            languageLabel(tag),
                            style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.Medium),
                            color = if (selected) MaterialTheme.colorScheme.onPrimary else ink
                        )
                    }
                }
            }
        }
    }
}

/** What the signature says in plain words; the technical data waits behind a button. */
@Composable
internal fun InfoPanel(
    state: OimStudioUiState,
    asset: OimLoadedAsset,
    onToggleLayerVisibility: (String) -> Unit,
    onToggleGrid: () -> Unit,
    onTogglePerformance: () -> Unit,
    onToggleParallax: () -> Unit,
    onClearAllCaches: () -> Unit
) {
    val doc = asset.document
    val report = asset.verification
    var technical by rememberSaveable { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(bottom = 16.dp)) {
        Text(
            stringResource(infoTitle(report.status)),
            style = MaterialTheme.typography.headlineSmall,
            modifier = Modifier.semantics { heading() }
        )
        Spacer(Modifier.height(8.dp))
        Text(stringResource(infoText(report.status)), style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(16.dp))
        if (doc != null) {
            Fact(R.string.fact_size, "${doc.canvas.width} × ${doc.canvas.height}")
            if (doc.languages.size > 1) Fact(R.string.fact_languages, doc.languages.size.toString())
        }
        if (report.signatureValid) {
            Fact(
                R.string.fact_permission,
                stringResource(
                    when (report.effectiveReeditPermission) {
                        ReeditPermission.PUBLIC -> R.string.permission_public
                        ReeditPermission.AUTHOR_ONLY -> R.string.permission_author
                        ReeditPermission.SEALED -> R.string.permission_sealed
                    }
                )
            )
        }
        TextButton(onClick = { technical = !technical }, contentPadding = PaddingValues(0.dp), modifier = Modifier.testTag("technical_data_button")) {
            Text(stringResource(if (technical) R.string.technical_hide else R.string.technical_show), style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold))
        }
        if (technical) TechnicalData(state, asset, onToggleLayerVisibility, onToggleGrid, onTogglePerformance, onToggleParallax, onClearAllCaches)
    }
}

@Composable
private fun TechnicalData(
    state: OimStudioUiState,
    asset: OimLoadedAsset,
    onToggleLayerVisibility: (String) -> Unit,
    onToggleGrid: () -> Unit,
    onTogglePerformance: () -> Unit,
    onToggleParallax: () -> Unit,
    onClearAllCaches: () -> Unit
) {
    val doc = asset.document
    val report = asset.verification
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    Fact(R.string.audit_verification, report.status.name)
    Fact(R.string.audit_seal, stringResource(if (report.imageHashMatches) R.string.audit_valid_m else R.string.audit_no_seal))
    Fact(R.string.audit_signature, stringResource(if (report.signatureValid) R.string.audit_valid_f else R.string.audit_not_verified))
    if (doc != null) Fact(R.string.audit_contract, doc.contractVersion)
    Fact(R.string.audit_decode, String.format("%.0f ms", asset.telemetry.totalMs))
    Text(report.reason, style = MaterialTheme.typography.bodyMedium, color = muted, modifier = Modifier.padding(vertical = 12.dp))

    Toggle(R.string.parallax, state.parallaxEnabled, onToggleParallax)
    Toggle(R.string.grid_100, state.showPixelGrid, onToggleGrid)
    Toggle(R.string.performance_overlay, state.showPerformance, onTogglePerformance)

    if (doc != null && doc.layers.isNotEmpty()) {
        Spacer(Modifier.height(12.dp))
        PanelTitle(R.string.layers, doc.layers.size)
        doc.layers.forEach { layer ->
            val hidden = layer.id in state.hiddenLayerIds
            val text = OimCanonicalizerAndVerifier.resolveContent(layer.content, state.selectedLanguage, doc.defaultLanguage).text
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(layer.name ?: layer.id, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(text.ifBlank { layer.rawType }, style = MaterialTheme.typography.bodyMedium, color = muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                IconButton(onClick = { onToggleLayerVisibility(layer.id) }, modifier = Modifier.testTag("toggle_layer_vis_${layer.id}")) {
                    Icon(
                        if (hidden) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility,
                        contentDescription = stringResource(if (hidden) R.string.show_layer else R.string.hide_layer),
                        tint = if (hidden) muted else MaterialTheme.colorScheme.onSurface,
                        modifier = Modifier.size(22.dp)
                    )
                }
            }
        }
    }

    Spacer(Modifier.height(12.dp))
    PanelTitle(R.string.png_blocks, asset.chunks.size)
    asset.chunks.forEach { chunk ->
        Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(chunk.type + (chunk.keyword?.let { " ($it)" } ?: ""), style = MaterialTheme.typography.bodyMedium)
            Text("${chunk.lengthBytes} B" + if (chunk.crcValid) "" else " CRC!", style = MaterialTheme.typography.bodyMedium, color = muted)
        }
    }

    state.cacheStats?.let { stats ->
        Row(Modifier.fillMaxWidth().padding(top = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(
                stringResource(R.string.kept_on_device, stats.l2UsedBytes / 1024f / 1024f),
                style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f)
            )
            OutlinedButton(onClick = onClearAllCaches, modifier = Modifier.testTag("sheet_clear_cache_button")) { Text(stringResource(R.string.clear)) }
        }
    }
}

@Composable
private fun PanelTitle(text: Int, vararg args: Any) {
    Text(stringResource(text, *args), style = MaterialTheme.typography.sectionTitle, modifier = Modifier.semantics { heading() })
}

@Composable
private fun Fact(label: Int, value: String) {
    HorizontalDivider()
    Row(
        Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}.padding(vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Text(stringResource(label), style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.End, modifier = Modifier.weight(1f))
    }
}

@Composable
private fun Toggle(label: Int, on: Boolean, onToggle: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().toggleable(on, role = Role.Switch) { onToggle() }.heightIn(min = 48.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(stringResource(label), style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
        Switch(checked = on, onCheckedChange = null)
    }
}

/** What the shield says: only a file signed by OIM and unchanged is an original. */
internal fun infoTitle(status: SecurityStatus): Int = when (status) {
    SecurityStatus.VERIFIED_TRUSTED -> R.string.info_original
    SecurityStatus.VERIFIED_SELF_SIGNED -> R.string.info_test
    SecurityStatus.IMAGE_UNSEALED -> R.string.info_unsealed
    SecurityStatus.UNSIGNED -> R.string.info_unsigned
    SecurityStatus.UNKNOWN_KEY -> R.string.info_unknown
    SecurityStatus.EXPIRED_KEY -> R.string.info_expired
    SecurityStatus.INVALID_SIGNATURE -> R.string.info_invalid
    SecurityStatus.REFUSED_TAMPERED -> R.string.info_altered
}

private fun infoText(status: SecurityStatus): Int = when (status) {
    SecurityStatus.VERIFIED_TRUSTED -> R.string.info_original_text
    SecurityStatus.VERIFIED_SELF_SIGNED -> R.string.info_test_text
    SecurityStatus.IMAGE_UNSEALED -> R.string.info_unsealed_text
    SecurityStatus.UNSIGNED -> R.string.info_unsigned_text
    SecurityStatus.UNKNOWN_KEY -> R.string.info_unknown_text
    SecurityStatus.EXPIRED_KEY -> R.string.info_expired_text
    SecurityStatus.INVALID_SIGNATURE, SecurityStatus.REFUSED_TAMPERED -> R.string.info_altered_text
}
