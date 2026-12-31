/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer.ui

import android.app.Application
import android.graphics.Bitmap
import android.net.Uri
import android.provider.OpenableColumns
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import media.oim.sdk.OimSdk
import media.oim.sdk.cache.OimCachePriority
import media.oim.sdk.cache.OimCacheSource
import media.oim.sdk.cache.OimCacheStats
import media.oim.sdk.crypto.OimCanonicalizerAndVerifier
import media.oim.sdk.model.OimLoadedAsset
import media.oim.viewer.library.OimLibraryClient
import media.oim.viewer.library.OimLibraryItem
import media.oim.viewer.library.OimLibraryLoadState
import media.oim.viewer.library.RecentWorks
import media.oim.viewer.library.WorkRef
import media.oim.viewer.library.withLatest
import media.oim.viewer.R
import media.oim.sdk.network.OimLoadStage
import media.oim.sdk.network.OimLoadState
import media.oim.sdk.network.OimRequest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class OimStudioUiState(
    /** True in the viewer, false at home. */
    val viewing: Boolean = false,
    /** The last works opened, the newest first. */
    val recents: List<WorkRef> = emptyList(),
    val isDarkTheme: Boolean = true,
    val apiBaseUrl: String = OimLibraryClient.DEFAULT_API_BASE_URL,
    val customCatalogUrl: String = "",
    val trustedKeysCount: Int = 0,
    val libraryState: OimLibraryLoadState = OimLibraryLoadState.Loading,
    val librarySearchQuery: String = "",
    val selectedCategory: String? = null,
    val loadState: OimLoadState = OimLoadState.Idle,
    val activeAsset: OimLoadedAsset? = null,
    val activeRequestKey: String? = null,
    val cacheSource: OimCacheSource? = null,
    val cacheStats: OimCacheStats? = null,
    val selectedLanguage: String = deviceLanguage(),
    val selectedPalette: String? = null,
    val selectedLayerId: String? = null,
    val hiddenLayerIds: Set<String> = emptySet(),
    val showPixelGrid: Boolean = false,
    val showPerformance: Boolean = false,
    /** The work in the viewer: its picture stands in while the file loads. */
    val opening: WorkRef? = null,
    /** The pages of the pack in the viewer; empty for a work on its own. */
    val pack: List<WorkRef> = emptyList(),
    val parallaxEnabled: Boolean = true,
    val replayTrigger: Int = 0,
    val statusBanner: String? = null,
    val errorMessage: String? = null
)

class OimStudioViewModel(application: Application) : AndroidViewModel(application) {

    private val sdk: OimSdk = OimSdk.getInstance(application.applicationContext)
    private val libraryClient = OimLibraryClient(context = application.applicationContext)
    private val recentWorks = RecentWorks(java.io.File(application.cacheDir, "recent-works"))
    private var activeLoadJob: Job? = null
    private var lastRequest: OimRequest? = null

    private val _uiState = MutableStateFlow(
        OimStudioUiState(
            cacheStats = sdk.getCacheStats(),
            trustedKeysCount = OimCanonicalizerAndVerifier.trustedKeyCount()
        )
    )
    val uiState: StateFlow<OimStudioUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            val saved = withContext(Dispatchers.IO) { recentWorks.read() }
            // A local file can only be opened again from the SDK's cache: the permission to read it is gone.
            val cached = sdk.getCacheStats().entries.filter { !it.isExpired }.mapTo(mutableSetOf()) { it.key }
            val usable = saved.filter { it.isRemote || it.key in cached }
            _uiState.update { s -> s.copy(recents = s.recents + usable.filter { u -> s.recents.none { it.key == u.key } }) }
        }
        syncKeysAndRefreshLibrary()
    }

    fun closeViewer() {
        activeLoadJob?.cancel()
        _uiState.update { it.copy(viewing = false) }
    }

    private fun text(id: Int, vararg args: Any): String = getApplication<Application>().getString(id, *args)

    fun toggleTheme() {
        _uiState.update { it.copy(isDarkTheme = !it.isDarkTheme) }
    }

    fun updateSearchQuery(query: String) {
        _uiState.update { it.copy(librarySearchQuery = query) }
    }

    fun selectCategory(category: String?) {
        _uiState.update { it.copy(selectedCategory = category) }
    }

    fun updateEndpoints(apiBaseUrl: String, customCatalogUrl: String) {
        val cleanBase = apiBaseUrl.trim().trimEnd('/').ifBlank { OimLibraryClient.DEFAULT_API_BASE_URL }
        val cleanCatalog = customCatalogUrl.trim()
        _uiState.update {
            it.copy(
                apiBaseUrl = cleanBase,
                customCatalogUrl = cleanCatalog
            )
        }
        syncKeysAndRefreshLibrary()
    }

    fun syncKeysAndRefreshLibrary() {
        viewModelScope.launch {
            _uiState.update { it.copy(libraryState = OimLibraryLoadState.Loading) }
            val state = _uiState.value
            sdk.syncPublicKeys(state.apiBaseUrl)
            val result = libraryClient.fetchPublicLibrary(
                apiBaseUrl = state.apiBaseUrl,
                customCatalogUrl = state.customCatalogUrl.ifBlank { null }
            )
            _uiState.update {
                it.copy(
                    libraryState = result,
                    trustedKeysCount = OimCanonicalizerAndVerifier.trustedKeyCount(),
                    cacheStats = sdk.getCacheStats()
                )
            }
        }
    }

    fun loadMoreLibrary() {
        val current = _uiState.value.libraryState as? OimLibraryLoadState.Loaded ?: return
        val cursor = current.nextCursor ?: return
        if (current.isLoadingMore) return

        viewModelScope.launch {
            _uiState.update { it.copy(libraryState = current.copy(isLoadingMore = true)) }
            val state = _uiState.value
            val nextPage = libraryClient.fetchPublicLibrary(
                apiBaseUrl = state.apiBaseUrl,
                customCatalogUrl = state.customCatalogUrl.ifBlank { null },
                cursor = cursor
            )
            when (nextPage) {
                is OimLibraryLoadState.Loaded -> {
                    val existingIds = current.items.mapTo(mutableSetOf()) { it.id + it.oimUrl }
                    val merged = current.items + nextPage.items.filter { (it.id + it.oimUrl) !in existingIds }
                    _uiState.update {
                        it.copy(
                            libraryState = current.copy(
                                items = merged,
                                nextCursor = nextPage.nextCursor,
                                isLoadingMore = false
                            )
                        )
                    }
                }
                is OimLibraryLoadState.Error -> {
                    _uiState.update {
                        it.copy(
                            libraryState = current.copy(isLoadingMore = false),
                            errorMessage = text(R.string.library_error_title)
                        )
                    }
                }
                OimLibraryLoadState.Loading -> Unit
            }
        }
    }

    fun openLibraryItem(item: OimLibraryItem) = open(item.toWork(_uiState.value.selectedLanguage), OimCachePriority.HIGH)

    fun openRecent(work: WorkRef) = open(work, OimCachePriority.NORMAL)

    /** Another page of the pack in the viewer. */
    fun openPage(page: WorkRef) {
        val state = _uiState.value
        if (page.key != state.opening?.key) open(page, OimCachePriority.HIGH, state.pack)
    }

    fun loadFromRemoteUrl(url: String) {
        val trimmed = url.trim()
        if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) {
            _uiState.update { it.copy(errorMessage = text(R.string.error_url)) }
            return
        }
        open(WorkRef(key = trimmed, label = trimmed.substringAfterLast('/').ifBlank { "remote.oim.png" }), OimCachePriority.NORMAL)
    }

    private fun open(work: WorkRef, priority: OimCachePriority, pack: List<WorkRef> = work.pages) = executeSdkLoad(
        work,
        OimRequest(key = work.key, label = work.label, remoteUrl = work.key.takeIf { work.isRemote }, priority = priority),
        pack
    )

    fun loadFromLocalUri(uri: Uri) {
        val resolver = getApplication<Application>().contentResolver
        val displayName = queryDisplayName(uri) ?: uri.lastPathSegment ?: "local.oim.png"
        executeSdkLoad(
            WorkRef(key = "local:$uri", label = displayName, image = uri.toString()),
            OimRequest(
                key = "local:$uri",
                label = displayName,
                rawBytesProvider = {
                    withContext(Dispatchers.IO) {
                        resolver.openInputStream(uri)?.use { it.readBytes() }
                            ?: throw IllegalStateException("Could not open the local file.")
                    }
                },
                priority = OimCachePriority.HIGH,
                // "Continue viewing" reads it from the cache: a day would drop it too soon.
                ttlMs = LOCAL_FILE_TTL_MS,
                forceRefresh = true
            )
        )
    }

    /** The finished work as the player draws it, for a file that brings no picture of its own. */
    fun savePicture(key: String, picture: Bitmap) {
        viewModelScope.launch {
            val path = withContext(Dispatchers.IO) { runCatching { recentWorks.savePicture(key, picture) }.getOrNull() } ?: return@launch
            updateRecents { list -> list.map { if (it.key == key) it.copy(image = path) else it } }
        }
    }

    private fun updateRecents(change: (List<WorkRef>) -> List<WorkRef>) {
        _uiState.update { it.copy(recents = change(it.recents)) }
        // Read when it runs: of two writes in a row, the last one always saves the latest list.
        viewModelScope.launch(Dispatchers.IO) { runCatching { recentWorks.write { _uiState.value.recents } } }
    }

    fun retryLastRequest() {
        val req = lastRequest ?: return
        val work = _uiState.value.opening ?: return
        executeSdkLoad(work, req.copy(forceRefresh = true), _uiState.value.pack)
    }

    private fun executeSdkLoad(work: WorkRef, request: OimRequest, pack: List<WorkRef> = emptyList()) {
        lastRequest = request
        _uiState.update {
            it.copy(
                viewing = true,
                opening = work,
                pack = pack,
                loadState = OimLoadState.Loading(OimLoadStage.CHECKING_CACHE),
                activeAsset = null,
                activeRequestKey = null
            )
        }
        activeLoadJob?.cancel()
        activeLoadJob = viewModelScope.launch {
            sdk.load(request).collect { loadState ->
                when (loadState) {
                    is OimLoadState.Idle -> {
                        _uiState.update { it.copy(loadState = loadState) }
                    }
                    is OimLoadState.Loading -> {
                        _uiState.update {
                            it.copy(
                                loadState = loadState,
                                errorMessage = null
                            )
                        }
                    }
                    is OimLoadState.Success -> {
                        val asset = loadState.asset
                        val preferredLang = resolveInitialLanguage(asset)
                        _uiState.update {
                            it.copy(
                                loadState = loadState,
                                activeAsset = asset,
                                activeRequestKey = request.key,
                                cacheSource = loadState.cacheSource,
                                cacheStats = sdk.getCacheStats(),
                                selectedLanguage = preferredLang,
                                selectedPalette = asset.document?.defaultPalette,
                                selectedLayerId = null,
                                hiddenLayerIds = emptySet(),
                                replayTrigger = it.replayTrigger + 1,
                                errorMessage = null
                            )
                        }
                        // "Continue viewing" keeps a pack as one entry, its cover.
                        if (!asset.verification.isRefused && (pack.isEmpty() || pack.first().key == work.key)) {
                            val shown = asset.document?.canvas?.aspectRatio
                            updateRecents { list ->
                                // The picture taken last time beats the bare PNG of a local file, which may be only its background.
                                val taken = list.firstOrNull { it.key == work.key }?.image?.takeIf { !work.isRemote }
                                list.withLatest(work.copy(pages = pack, aspect = shown ?: work.aspect, image = taken ?: work.image))
                            }
                        }
                    }
                    is OimLoadState.DegradedFromCache -> {
                        val asset = loadState.asset
                        val preferredLang = resolveInitialLanguage(asset)
                        _uiState.update {
                            it.copy(
                                loadState = loadState,
                                activeAsset = asset,
                                activeRequestKey = request.key,
                                cacheSource = loadState.cacheSource,
                                cacheStats = sdk.getCacheStats(),
                                selectedLanguage = preferredLang,
                                selectedPalette = asset.document?.defaultPalette,
                                selectedLayerId = null,
                                hiddenLayerIds = emptySet(),
                                replayTrigger = it.replayTrigger + 1,
                                statusBanner = text(R.string.offline_copy)
                            )
                        }
                    }
                    is OimLoadState.Failure -> {
                        _uiState.update {
                            it.copy(
                                loadState = loadState,
                                cacheStats = sdk.getCacheStats()
                            )
                        }
                    }
                }
            }
        }
    }

    /** The language the reader picked, else the device's; null until they pick one. */
    private var pickedLanguage: String? = null

    private fun resolveInitialLanguage(asset: OimLoadedAsset): String =
        pickLanguage(asset.document?.languages.orEmpty(), asset.document?.defaultLanguage, pickedLanguage ?: deviceLanguage())

    fun exportActiveOimToUri(uri: Uri) {
        val rawBytes = _uiState.value.activeAsset?.rawBytes ?: return
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) {
                    getApplication<Application>().contentResolver.openOutputStream(uri)?.use { out ->
                        out.write(rawBytes)
                        out.flush()
                    } ?: error("Could not write the file.")
                }
                _uiState.update {
                    it.copy(statusBanner = text(R.string.saved))
                }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(errorMessage = text(R.string.error_save))
                }
            }
        }
    }

    fun setLanguage(lang: String) {
        pickedLanguage = lang
        _uiState.update { it.copy(selectedLanguage = lang) }
    }

    fun setPalette(palette: String?) {
        _uiState.update { it.copy(selectedPalette = palette) }
    }

    fun replayAnimations() {
        _uiState.update { it.copy(replayTrigger = it.replayTrigger + 1) }
    }

    fun selectLayer(layerId: String?) {
        _uiState.update { it.copy(selectedLayerId = layerId) }
    }

    fun toggleLayerVisibility(layerId: String) {
        _uiState.update { current ->
            val updated = if (layerId in current.hiddenLayerIds) {
                current.hiddenLayerIds - layerId
            } else {
                current.hiddenLayerIds + layerId
            }
            current.copy(hiddenLayerIds = updated)
        }
    }

    fun togglePixelGrid() {
        _uiState.update { it.copy(showPixelGrid = !it.showPixelGrid) }
    }

    fun togglePerformance() {
        _uiState.update { it.copy(showPerformance = !it.showPerformance) }
    }

    fun toggleParallax() {
        _uiState.update { it.copy(parallaxEnabled = !it.parallaxEnabled) }
    }

    fun togglePinCritical(key: String, pinCritical: Boolean) {
        sdk.setPriority(key, if (pinCritical) OimCachePriority.CRITICAL else OimCachePriority.NORMAL)
        _uiState.update {
            it.copy(
                cacheStats = sdk.getCacheStats(),
                statusBanner = text(if (pinCritical) R.string.pinned else R.string.unpinned)
            )
        }
    }

    fun clearAllCaches() {
        sdk.clearAllCaches()
        updateRecents { emptyList() }
        _uiState.update {
            it.copy(
                cacheStats = sdk.getCacheStats(),
                statusBanner = text(R.string.cache_cleared)
            )
        }
    }

    fun dismissBanner() {
        _uiState.update { it.copy(statusBanner = null, errorMessage = null) }
    }

    private fun queryDisplayName(uri: Uri): String? {
        return try {
            getApplication<Application>().contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (idx >= 0 && cursor.moveToFirst()) cursor.getString(idx) else null
            }
        } catch (_: Exception) {
            null
        }
    }
}

private const val LOCAL_FILE_TTL_MS = 30L * 24 * 60 * 60 * 1000

/** The device's language when the app speaks it (es, en), else English: files open in it when they have it. */
internal fun deviceLanguage(locale: java.util.Locale = java.util.Locale.getDefault()): String =
    if (locale.language.equals("es", ignoreCase = true)) "es" else "en"

/** [preferred] when the file has it, else the file's default, else its first language. */
internal fun pickLanguage(languages: List<String>, defaultLanguage: String?, preferred: String): String =
    languages.firstOrNull { it.equals(preferred, ignoreCase = true) }
        ?: defaultLanguage?.takeIf { it.isNotBlank() }
        ?: languages.firstOrNull()
        ?: preferred
