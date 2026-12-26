// Makes a CapCut project folder with clips already on the timeline, one after another.
// Format worked out from projects made by CapCut 10.0.0 on a Mac. CapCut does not document it.
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(os.homedir(), 'Movies/CapCut/User Data/Projects/com.lveditor.draft');
const DEFAULTS = { new_version: '197.0.0', app_version: '10.0.0' };
const id = () => crypto.randomUUID().toUpperCase();
const us = (seconds) => Math.round(seconds * 1e6);
const lists = (names) => Object.fromEntries(names.split(' ').map((n) => [n, []]));

const MATERIALS = 'flowers videos tail_leaders audios images texts effects stickers canvases transitions audio_effects audio_fades beats material_animations placeholders placeholder_infos speeds common_mask chromas text_templates realtime_denoises audio_pannings audio_pitch_shifts video_trackings hsl drafts color_curves hsl_curves primary_color_wheels log_color_wheels video_effects ai_text_effects ai_generate_holders audio_balances handwrites manual_deformations manual_beautys plugin_effects sound_channel_mappings green_screens shapes material_colors digital_humans digital_human_model_dressing smart_crops ai_translates audio_track_indexes loudnesses vocal_beautifys vocal_separations smart_relights time_marks multi_language_refs video_shadows video_strokes video_radius';

const videoMaterial = (c) => ({
  id: id(), unique_id: '', type: 'video', duration: us(c.duration), path: c.file, media_path: '', local_id: '', has_audio: true,
  reverse_path: '', intensifies_path: '', reverse_intensifies_path: '', intensifies_audio_path: '', cartoon_path: '',
  width: c.width, height: c.height, category_id: '', category_name: 'local', material_id: '', material_name: path.basename(c.file), material_url: '',
  crop: { upper_left_x: 0, upper_left_y: 0, upper_right_x: 1, upper_right_y: 0, lower_left_x: 0, lower_left_y: 1, lower_right_x: 1, lower_right_y: 1 },
  crop_ratio: 'free', audio_fade: null, crop_scale: 1, extra_type_option: 0,
  stable: { stable_level: 0, matrix_path: '', time_range: { start: 0, duration: 0 } },
  matting: { flag: 0, path: '', interactiveTime: [], has_use_quick_brush: false, strokes: [], has_use_quick_eraser: false, expansion: 0, feather: 0, reverse: false, custom_matting_id: '', enable_matting_stroke: false, is_clould: false, mask_video_path: '', cloud_product_fps: 0, usage: '' },
  source: 0, source_platform: 0, formula_id: '', check_flag: 62978047,
  video_algorithm: {
    algorithms: [], time_range: null, path: '', gameplay_configs: [], ai_in_painting_config: [], complement_frame_config: null, motion_blur_config: null, deflicker: null, noise_reduction: null, quality_enhance: null, super_resolution: null, ai_background_configs: [], smart_complement_frame: null, aigc_generate: null, aigc_generate_list: [], mouth_shape_driver: null, ai_expression_driven: null, ai_motion_driven: null, image_interpretation: null,
    story_video_modify_video_config: { task_id: '', is_overwrite_last_video: false, tracker_task_id: '', generate_id: '', generate_card_id: '' }, skip_algorithm_index: [],
  },
  is_unified_beauty_mode: false, is_set_beauty_mode: false, object_locked: null, smart_motion: null, multi_camera_info: null, freeze: null, picture_from: 'none', picture_set_category_id: '', picture_set_category_name: '', team_id: '',
  local_material_id: crypto.randomUUID(), origin_material_id: '', request_id: '', has_sound_separated: false, is_text_edit_overdub: false, is_ai_generate_content: false, is_video_copilot_aigc_content: false, aigc_type: 'none', is_copyright: false, aigc_history_id: '', aigc_item_id: '', local_material_from: '', smart_match_info: null,
  beauty_face_preset_infos: [], beauty_body_preset_id: '', beauty_face_auto_preset: { preset_id: '', name: '', rate_map: '', scene: '' }, beauty_face_auto_preset_infos: [], beauty_body_auto_preset: null, live_photo_timestamp: -1, live_photo_cover_path: '', content_feature_info: null, corner_pin: null, surface_trackings: [],
  video_mask_stroke: { resource_id: '', path: '', type: '', color: '', size: 0, alpha: 0, distance: 0, texture: 0, horizontal_shift: 0, vertical_shift: 0 },
  video_mask_shadow: { resource_id: '', path: '', color: '', alpha: 0, blur: 0, distance: 0, angle: 0 }, pre_applied_vip_materials: [], workflow_node_id: '',
});

// Every video segment points at one of each of these.
const extras = () => ({
  speeds: { id: id(), type: 'speed', mode: 0, speed: 1, curve_speed: null },
  placeholder_infos: { id: id(), type: 'placeholder_info', meta_type: 'none', res_path: '', res_text: '', error_path: '', error_text: '' },
  canvases: { id: id(), type: 'canvas_color', color: '', blur: 0, image: '', album_image: '', image_id: '', image_name: '', source_platform: 0, team_id: '' },
  sound_channel_mappings: { id: id(), type: '', audio_channel_mapping: 0, is_config_open: false },
  material_colors: { id: id(), is_color_clip: false, is_gradient: false, solid_color: '', gradient_colors: [], gradient_percents: [], gradient_angle: 90, width: 0, height: 0 },
  vocal_separations: { id: id(), type: 'vocal_separation', choice: 0, removed_sounds: [], time_range: null, production_path: '', final_algorithm: '', enter_from: '' },
});

const segment = (material, refs, start) => ({
  id: id(), source_timerange: { start: 0, duration: material.duration }, target_timerange: { start, duration: material.duration }, render_timerange: { start: 0, duration: 0 },
  desc: '', state: 0, speed: 1, is_loop: false, is_tone_modify: false, reverse: false, intensifies_audio: false, cartoon: false, volume: 1, last_nonzero_volume: 1,
  clip: { scale: { x: 1, y: 1 }, rotation: 0, rotation3d: [], transform: { x: 0, y: 0 }, flip: { vertical: false, horizontal: false }, alpha: 1 }, uniform_scale: { on: true, value: 1 },
  material_id: material.id, extra_material_refs: refs, render_index: 0, keyframe_refs: [], enable_lut: true, enable_adjust: true, enable_hsl: false, visible: true, group_id: '', enable_color_curves: true, enable_hsl_curves: true, track_render_index: 0,
  hdr_settings: { mode: 1, intensity: 1, nits: 1000 }, hdr_vivid_settings: null, enable_color_wheels: true, track_attribute: 0, is_placeholder: false, template_id: '', enable_smart_color_adjust: false, template_scene: 'default', common_keyframes: [], caption_info: null,
  responsive_layout: { enable: false, target_follow: '', size_layout: 0, horizontal_pos_layout: 0, vertical_pos_layout: 0 },
  enable_color_match_adjust: false, enable_color_correct_adjust: false, enable_adjust_mask: false, raw_segment_id: '', lyric_keyframes: null, enable_video_mask: true, digital_human_template_group_id: '', color_correct_alg_result: '', source: 'segmentsourcenormal', enable_mask_stroke: false, enable_mask_shadow: false, enable_color_adjust_pro: false, segment_color_tag: '', lumi_occlusion: null,
});

// clips: [{ file, title, duration (s), width, height, fps }]. like: { new_version, app_version } of the installed CapCut.
function timeline(clips, like = {}) {
  const v = { ...DEFAULTS, ...like }, [first] = clips, materials = lists(MATERIALS), segments = [];
  let at = 0;
  for (const c of clips) {
    const video = videoMaterial(c), more = extras();
    materials.videos.push(video);
    for (const [kind, m] of Object.entries(more)) materials[kind].push(m);
    segments.push(segment(video, Object.values(more).map((m) => m.id), at));
    at += video.duration;
  }
  const platform = () => ({ os: 'mac', os_version: '', app_id: 359289, app_version: v.app_version, app_source: 'cc', device_id: '', hard_disk_id: '', mac_address: '' });
  return {
    id: id(), version: 360000, new_version: v.new_version, name: '', duration: at, create_time: 0, update_time: 0, fps: first.fps > 45 ? 60 : 30, is_drop_frame_timecode: false, color_space: 0,
    config: { video_mute: false, record_audio_last_index: 1, extract_audio_last_index: 1, original_sound_last_index: 1, subtitle_recognition_id: '', subtitle_taskinfo: [], lyrics_recognition_id: '', lyrics_taskinfo: [], subtitle_sync: true, lyrics_sync: true, voice_change_sync: false, sticker_max_index: 1, adjust_max_index: 1, material_save_mode: 0, export_range: null, maintrack_adsorb: true, combination_max_index: 1, attachment_info: [], zoom_info_params: null, system_font_list: [], multi_language_mode: 'none', multi_language_main: 'none', multi_language_current: 'none', multi_language_list: [], subtitle_keywords_config: null, use_float_render: false, hdr_vivid: false },
    canvas_config: { ratio: 'original', width: first.width, height: first.height, background: null },
    tracks: [{ id: id(), type: 'video', segments, flag: 0, attribute: 0, name: '', is_default_name: true, track_color_tag: '' }],
    group_container: null, materials, keyframes: lists('videos audios texts stickers filters adjusts handwrites effects'), keyframe_graph_list: [],
    platform: platform(), last_modified_platform: platform(),
    mutable_config: null, cover: null, retouch_cover: null, extra_info: null, relationships: [], mixed_track_mode_on: false, render_index_track_mode_on: true, free_render_index_mode_on: false, static_cover_image_path: '', source: 'default', time_marks: null, path: '', lyrics_effects: [],
    uneven_animation_template_info: { composition: '', content: '', order: '', sub_template_info_list: [] }, draft_type: 'video', smart_ads_info: { page_from: '', routine: '', draft_url: '' },
    function_assistant_info: { smart_rec_applied: false, fixed_rec_applied: false, auto_adjust: false, auto_adjust_segid_list: [], color_correction: false, color_correction_segid_list: [], enhance_quality: false, smooth_slow_motion: false, deflicker_segid_list: [], video_noise_segid_list: [], enhance_quality_segid_list: [], smart_segid_list: [], retouch: false, retouch_segid_list: [], enhande_voice: false, enhance_voice_segid_list: [], audio_noise_segid_list: [], auto_caption: false, auto_caption_segid_list: [], auto_caption_template_id: '', caption_opt: false, caption_opt_segid_list: [], eye_correction: false, eye_correction_segid_list: [], normalize_loudness: false, normalize_loudness_segid_list: [], normalize_loudness_audio_denoise_segid_list: [], auto_adjust_fixed: false, auto_adjust_fixed_value: 50, color_correction_fixed: false, color_correction_fixed_value: 50, normalize_loudness_fixed: false, enhande_voice_fixed: false, retouch_fixed: false, enhance_quality_fixed: false, smooth_slow_motion_fixed: false, fps: { num: 0, den: 1 } },
  };
}

function metaInfo({ draft, name, root, draftId, now, bytes }) {
  const sec = Math.floor(now / 1000);
  const media = draft.materials.videos.map((v) => ({
    ai_group_type: '', create_time: sec, duration: v.duration, enter_from: 0, extra_info: v.material_name, file_Path: v.path, height: v.height, id: v.local_material_id, import_time: sec, import_time_ms: now * 1000, item_source: 1, material_color_tag: '', md5: '', metetype: 'video',
    roughcut_time_range: { duration: v.duration, start: 0 }, sub_time_range: { duration: -1, start: -1 }, type: 0, width: v.width,
  }));
  return {
    cloud_draft_cover: false, cloud_draft_sync: false, cloud_package_completed_time: '', draft_cloud_capcut_purchase_info: '', draft_cloud_last_action_download: false, draft_cloud_package_type: '', draft_cloud_purchase_info: '', draft_cloud_template_id: '', draft_cloud_tutorial_info: '', draft_cloud_videocut_purchase_info: '',
    draft_cover: 'draft_cover.jpg', draft_deeplink_url: '', draft_enterprise_info: { draft_enterprise_extra: '', draft_enterprise_id: '', draft_enterprise_name: '', enterprise_material: [] },
    draft_fold_path: path.join(root, name), draft_has_unfinished_aigc_video_effect: false, draft_id: draftId, draft_is_ae_produce: false, draft_is_ai_packaging_used: false, draft_is_ai_shorts: false, draft_is_ai_translate: false, draft_is_article_video_draft: false, draft_is_cloud_temp_draft: false, draft_is_from_deeplink: 'false', draft_is_infinite_canvas_draft: false, draft_is_invisible: false, draft_is_pippit_draft: false, draft_is_web_article_video: false,
    draft_materials: [0, 1, 2, 3, 6, 7, 8].map((type) => ({ type, value: type ? [] : media })), draft_materials_copied_info: [], draft_name: name, draft_need_rename_folder: false, draft_new_version: '', draft_removable_storage_device: '', draft_root_path: root, draft_segment_extra_info: [], draft_timeline_materials_size_: bytes, draft_type: '', draft_web_article_video_enter_from: '',
    pippit_avatar_url: '', pippit_extra_info: '', pippit_id: '', pippit_user_name: '', tm_draft_cloud_completed: '', tm_draft_cloud_entry_id: -1, tm_draft_cloud_modified: 0, tm_draft_cloud_parent_entry_id: -1, tm_draft_cloud_space_id: -1, tm_draft_cloud_user_id: -1,
    tm_draft_create: now * 1000, tm_draft_modified: now * 1000, tm_draft_removed: 0, tm_duration: draft.duration,
  };
}

// The versions in the newest project on this Mac, so CapCut doesn't see a project from an older or newer app.
async function installedVersions(root) {
  const found = [];
  for (const d of await fsp.readdir(root, { withFileTypes: true })) {
    if (!d.isDirectory() || d.name.startsWith('.')) continue;
    const file = path.join(root, d.name, 'draft_info.json');
    const s = await fsp.stat(file).catch(() => null);
    if (s) found.push([s.mtimeMs, file]);
  }
  for (const [, file] of found.sort((a, b) => b[0] - a[0])) {
    try {
      const j = JSON.parse(await fsp.readFile(file, 'utf8'));
      if (j.new_version) return { new_version: j.new_version, app_version: j.last_modified_platform?.app_version || j.platform?.app_version || DEFAULTS.app_version };
    } catch { /* unreadable project: try the next one */ }
  }
  return DEFAULTS;
}

const folderName = (s) => String(s || '').replace(/[/\\:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+/, '').slice(0, 80).trim() || 'Clip';

async function createProject(clips, { root = ROOT, cover } = {}) {
  if (!clips?.length) throw new Error('Pick a clip first.');
  for (const c of clips) {
    if (!(await fsp.stat(c.file).catch(() => null))?.isFile()) throw new Error(`"${c.title}" is no longer on disk.`);
    if (!(c.duration > 0 && c.width > 0 && c.height > 0)) throw new Error(`"${c.title}" has no length or size.`);
  }
  if (!(await fsp.stat(root).catch(() => null))?.isDirectory()) throw new Error("CapCut's project folder wasn't found. Open CapCut once, then try again.");
  const draft = timeline(clips, await installedVersions(root));
  const now = Date.now(), sec = Math.floor(now / 1000), draftId = id();
  const sizes = await Promise.all([...new Set(clips.map((c) => c.file))].map(async (f) => (await fsp.stat(f)).size));
  const bytes = sizes.reduce((a, b) => a + b, 0);
  const base = folderName(clips.length > 1 ? `${clips[0].title} + ${clips.length - 1} more` : clips[0].title);
  const tmp = path.join(root, `.better-twitch-${crypto.randomUUID()}`), sub = path.join(tmp, 'Timelines', draft.id);
  const json = (file, data) => fsp.writeFile(file, JSON.stringify(data));
  try {
    await fsp.mkdir(sub, { recursive: true });
    await json(path.join(tmp, 'draft_info.json'), draft);
    await json(path.join(sub, 'draft_info.json'), draft);
    await json(path.join(tmp, 'Timelines/project.json'), {
      config: { color_space: -1, hdr_vivid: false, mixed_track_mode_on: false, render_index_track_mode_on: false, use_float_render: false }, create_time: now * 1000, id: id(), main_timeline_id: draft.id,
      timelines: [{ create_time: now * 1000, id: draft.id, is_marked_delete: false, name: 'Timeline 01', update_time: now * 1000 }], update_time: now * 1000, version: 0,
    });
    await json(path.join(tmp, 'timeline_layout.json'), { dockItems: [{ dockIndex: 0, ratio: 1, timelineIds: [draft.id], timelineNames: ['Timeline 01'] }], layoutOrientation: 1 });
    await fsp.writeFile(path.join(tmp, 'draft_settings'), `[General]\ndraft_create_time=${sec}\ndraft_last_edit_time=${sec}\nreal_edit_keys=0\nreal_edit_seconds=0\n`);
    if (cover) await fsp.copyFile(cover, path.join(tmp, 'draft_cover.jpg'));
    for (let n = 1; n < 1000; n++) {
      const name = n > 1 ? `${base} ${n}` : base, dir = path.join(root, name);
      if (fs.existsSync(dir)) continue;
      await json(path.join(tmp, 'draft_meta_info.json'), metaInfo({ draft, name, root, draftId, now, bytes }));
      try { await fsp.rename(tmp, dir); } catch (e) { if (['ENOTEMPTY', 'EEXIST', 'ENOTDIR'].includes(e.code)) continue; throw e; }
      return { dir, name, draftId, timelineId: draft.id };
    }
    throw new Error(`Too many CapCut projects are named "${base}".`);
  } finally {
    await fsp.rm(tmp, { recursive: true, force: true }); // only our own temp folder; already gone after a rename
  }
}

module.exports = { timeline, createProject, ROOT };
