import * as migration_20260727_123459_initial from './20260727_123459_initial'
import * as migration_20260810_135732_r2_storage from './20260810_135732_r2_storage'
import * as migration_20260810_145335_image_sizes from './20260810_145335_image_sizes'
import * as migration_20261105_094814_article_previous_slugs from './20261105_094814_article_previous_slugs'
import * as migration_20261106_111409_article_featured from './20261106_111409_article_featured'
import * as migration_20261106_134415_payload_3_93 from './20261106_134415_payload_3_93'
import * as migration_20261107_161231_scheduled_publish from './20261107_161231_scheduled_publish'
import * as migration_20261107_161315_editorial_status_enum from './20261107_161315_editorial_status_enum'
import * as migration_20261109_094550_storage_object_key from './20261109_094550_storage_object_key'
import * as migration_20261109_102521_newsletter_subscribers from './20261109_102521_newsletter_subscribers'
import * as migration_20261110_095447_scout_step1 from './20261110_095447_scout_step1'
import * as migration_20261110_103703_scout_step2 from './20261110_103703_scout_step2'
import * as migration_20261112_144344_scout_events from './20261112_144344_scout_events'
import * as migration_20261112_155209_related_games_gallery from './20261112_155209_related_games_gallery'
import * as migration_20261112_163903_review_score from './20261112_163903_review_score'
import * as migration_20261113_083945_roles_readers from './20261113_083945_roles_readers'
import * as migration_20261113_094425_comments from './20261113_094425_comments'
import * as migration_20261116_130858_french_version from './20261116_130858_french_version'
import * as migration_20261116_165443_media_credit from './20261116_165443_media_credit'
import * as migration_20261117_095500_games_library from './20261117_095500_games_library'
import * as migration_20261117_104444_drop_old_game_fields from './20261117_104444_drop_old_game_fields'
import * as migration_20261118_085243_game_follows from './20261118_085243_game_follows'
import * as migration_20261118_125206_live_rehearsal from './20261118_125206_live_rehearsal'
import * as migration_20261118_154700_platforms_collection from './20261118_154700_platforms_collection'
import * as migration_20261124_133651_esport_data from './20261124_133651_esport_data'
import * as migration_20261124_153105_esport_recap from './20261124_153105_esport_recap'
import * as migration_20261124_160303_esport_kind from './20261124_160303_esport_kind'
import * as migration_20261125_092756_article_spoiler from './20261125_092756_article_spoiler'
import * as migration_20261125_104446_tournament_structure from './20261125_104446_tournament_structure'
import * as migration_20261125_131622_esport_kind_qualification from './20261125_131622_esport_kind_qualification'
import * as migration_20261125_133556_esport_follows from './20261125_133556_esport_follows'
import * as migration_20261125_141612_push_subscriptions from './20261125_141612_push_subscriptions'
import * as migration_20261126_133214_game_image_library from './20261126_133214_game_image_library'
import * as migration_20261127_092722_events from './20261127_092722_events'
import * as migration_20261127_105652_notify_spoiler_prefs from './20261127_105652_notify_spoiler_prefs'
import * as migration_20261127_141516_esport_competitions from './20261127_141516_esport_competitions'
import * as migration_20261127_155158_esport_teams from './20261127_155158_esport_teams'
import * as migration_20261127_162421_esport_players from './20261127_162421_esport_players'
import * as migration_20261130_111608_esport_editions from './20261130_111608_esport_editions'
import * as migration_20261130_140119_esport_dota2 from './20261130_140119_esport_dota2'
import * as migration_20261201_132719_scout_event_facts from './20261201_132719_scout_event_facts'
import * as migration_20261202_103059_esport_descriptions from './20261202_103059_esport_descriptions'
import * as migration_20261207_105612_youtube_channels from './20261207_105612_youtube_channels'
import * as migration_20261208_102306_social_posts from './20261208_102306_social_posts'
import * as migration_20261208_141516_comment_notifications from './20261208_141516_comment_notifications'
import * as migration_20261208_161444_game_notifications from './20261208_161444_game_notifications'
import * as migration_20261210_101330_article_hooks from './20261210_101330_article_hooks'
import * as migration_20261210_145452_game_details from './20261210_145452_game_details'
import * as migration_20261215_155657_game_lists from './20261215_155657_game_lists'
import * as migration_20261216_094101_game_entry_list_before from './20261216_094101_game_entry_list_before'
import * as migration_20261216_101022_game_lists_v2 from './20261216_101022_game_lists_v2'
import * as migration_20261216_110000_game_stats_backfill from './20261216_110000_game_stats_backfill'
import * as migration_20261216_130653_drop_list_before from './20261216_130653_drop_list_before'
import * as migration_20261216_154312_runs_with_dlc from './20261216_154312_runs_with_dlc'
import * as migration_20261217_113652_reader_profiles from './20261217_113652_reader_profiles'
import * as migration_20261222_104805_semantic_search from './20261222_104805_semantic_search'
import * as migration_20261223_153121_monitoring from './20261223_153121_monitoring'
import * as migration_20261225_101355_analytics from './20261225_101355_analytics'
import * as migration_20261231_120000_analytics_robot from './20261231_120000_analytics_robot'

export const migrations = [
  {
    up: migration_20260727_123459_initial.up,
    down: migration_20260727_123459_initial.down,
    name: '20260727_123459_initial',
  },
  {
    up: migration_20260810_135732_r2_storage.up,
    down: migration_20260810_135732_r2_storage.down,
    name: '20260810_135732_r2_storage',
  },
  {
    up: migration_20260810_145335_image_sizes.up,
    down: migration_20260810_145335_image_sizes.down,
    name: '20260810_145335_image_sizes',
  },
  {
    up: migration_20261105_094814_article_previous_slugs.up,
    down: migration_20261105_094814_article_previous_slugs.down,
    name: '20261105_094814_article_previous_slugs',
  },
  {
    up: migration_20261106_111409_article_featured.up,
    down: migration_20261106_111409_article_featured.down,
    name: '20261106_111409_article_featured',
  },
  {
    up: migration_20261106_134415_payload_3_93.up,
    down: migration_20261106_134415_payload_3_93.down,
    name: '20261106_134415_payload_3_93',
  },
  {
    up: migration_20261107_161231_scheduled_publish.up,
    down: migration_20261107_161231_scheduled_publish.down,
    name: '20261107_161231_scheduled_publish',
  },
  {
    up: migration_20261107_161315_editorial_status_enum.up,
    down: migration_20261107_161315_editorial_status_enum.down,
    name: '20261107_161315_editorial_status_enum',
  },
  {
    up: migration_20261109_094550_storage_object_key.up,
    down: migration_20261109_094550_storage_object_key.down,
    name: '20261109_094550_storage_object_key',
  },
  {
    up: migration_20261109_102521_newsletter_subscribers.up,
    down: migration_20261109_102521_newsletter_subscribers.down,
    name: '20261109_102521_newsletter_subscribers',
  },
  {
    up: migration_20261110_095447_scout_step1.up,
    down: migration_20261110_095447_scout_step1.down,
    name: '20261110_095447_scout_step1',
  },
  {
    up: migration_20261110_103703_scout_step2.up,
    down: migration_20261110_103703_scout_step2.down,
    name: '20261110_103703_scout_step2',
  },
  {
    up: migration_20261112_144344_scout_events.up,
    down: migration_20261112_144344_scout_events.down,
    name: '20261112_144344_scout_events',
  },
  {
    up: migration_20261112_155209_related_games_gallery.up,
    down: migration_20261112_155209_related_games_gallery.down,
    name: '20261112_155209_related_games_gallery',
  },
  {
    up: migration_20261112_163903_review_score.up,
    down: migration_20261112_163903_review_score.down,
    name: '20261112_163903_review_score',
  },
  {
    up: migration_20261113_083945_roles_readers.up,
    down: migration_20261113_083945_roles_readers.down,
    name: '20261113_083945_roles_readers',
  },
  {
    up: migration_20261113_094425_comments.up,
    down: migration_20261113_094425_comments.down,
    name: '20261113_094425_comments',
  },
  {
    up: migration_20261116_130858_french_version.up,
    down: migration_20261116_130858_french_version.down,
    name: '20261116_130858_french_version',
  },
  {
    up: migration_20261116_165443_media_credit.up,
    down: migration_20261116_165443_media_credit.down,
    name: '20261116_165443_media_credit',
  },
  {
    up: migration_20261117_095500_games_library.up,
    down: migration_20261117_095500_games_library.down,
    name: '20261117_095500_games_library',
  },
  {
    up: migration_20261117_104444_drop_old_game_fields.up,
    down: migration_20261117_104444_drop_old_game_fields.down,
    name: '20261117_104444_drop_old_game_fields',
  },
  {
    up: migration_20261118_085243_game_follows.up,
    down: migration_20261118_085243_game_follows.down,
    name: '20261118_085243_game_follows',
  },
  {
    up: migration_20261118_125206_live_rehearsal.up,
    down: migration_20261118_125206_live_rehearsal.down,
    name: '20261118_125206_live_rehearsal',
  },
  {
    up: migration_20261118_154700_platforms_collection.up,
    down: migration_20261118_154700_platforms_collection.down,
    name: '20261118_154700_platforms_collection',
  },
  {
    up: migration_20261124_133651_esport_data.up,
    down: migration_20261124_133651_esport_data.down,
    name: '20261124_133651_esport_data',
  },
  {
    up: migration_20261124_153105_esport_recap.up,
    down: migration_20261124_153105_esport_recap.down,
    name: '20261124_153105_esport_recap',
  },
  {
    up: migration_20261124_160303_esport_kind.up,
    down: migration_20261124_160303_esport_kind.down,
    name: '20261124_160303_esport_kind',
  },
  {
    up: migration_20261125_092756_article_spoiler.up,
    down: migration_20261125_092756_article_spoiler.down,
    name: '20261125_092756_article_spoiler',
  },
  {
    up: migration_20261125_104446_tournament_structure.up,
    down: migration_20261125_104446_tournament_structure.down,
    name: '20261125_104446_tournament_structure',
  },
  {
    up: migration_20261125_131622_esport_kind_qualification.up,
    down: migration_20261125_131622_esport_kind_qualification.down,
    name: '20261125_131622_esport_kind_qualification',
  },
  {
    up: migration_20261125_133556_esport_follows.up,
    down: migration_20261125_133556_esport_follows.down,
    name: '20261125_133556_esport_follows',
  },
  {
    up: migration_20261125_141612_push_subscriptions.up,
    down: migration_20261125_141612_push_subscriptions.down,
    name: '20261125_141612_push_subscriptions',
  },
  {
    up: migration_20261126_133214_game_image_library.up,
    down: migration_20261126_133214_game_image_library.down,
    name: '20261126_133214_game_image_library',
  },
  {
    up: migration_20261127_092722_events.up,
    down: migration_20261127_092722_events.down,
    name: '20261127_092722_events',
  },
  {
    up: migration_20261127_105652_notify_spoiler_prefs.up,
    down: migration_20261127_105652_notify_spoiler_prefs.down,
    name: '20261127_105652_notify_spoiler_prefs',
  },
  {
    up: migration_20261127_141516_esport_competitions.up,
    down: migration_20261127_141516_esport_competitions.down,
    name: '20261127_141516_esport_competitions',
  },
  {
    up: migration_20261127_155158_esport_teams.up,
    down: migration_20261127_155158_esport_teams.down,
    name: '20261127_155158_esport_teams',
  },
  {
    up: migration_20261127_162421_esport_players.up,
    down: migration_20261127_162421_esport_players.down,
    name: '20261127_162421_esport_players',
  },
  {
    up: migration_20261130_111608_esport_editions.up,
    down: migration_20261130_111608_esport_editions.down,
    name: '20261130_111608_esport_editions',
  },
  {
    up: migration_20261130_140119_esport_dota2.up,
    down: migration_20261130_140119_esport_dota2.down,
    name: '20261130_140119_esport_dota2',
  },
  {
    up: migration_20261201_132719_scout_event_facts.up,
    down: migration_20261201_132719_scout_event_facts.down,
    name: '20261201_132719_scout_event_facts',
  },
  {
    up: migration_20261202_103059_esport_descriptions.up,
    down: migration_20261202_103059_esport_descriptions.down,
    name: '20261202_103059_esport_descriptions',
  },
  {
    up: migration_20261207_105612_youtube_channels.up,
    down: migration_20261207_105612_youtube_channels.down,
    name: '20261207_105612_youtube_channels',
  },
  {
    up: migration_20261208_102306_social_posts.up,
    down: migration_20261208_102306_social_posts.down,
    name: '20261208_102306_social_posts',
  },
  {
    up: migration_20261208_141516_comment_notifications.up,
    down: migration_20261208_141516_comment_notifications.down,
    name: '20261208_141516_comment_notifications',
  },
  {
    up: migration_20261208_161444_game_notifications.up,
    down: migration_20261208_161444_game_notifications.down,
    name: '20261208_161444_game_notifications',
  },
  {
    up: migration_20261210_101330_article_hooks.up,
    down: migration_20261210_101330_article_hooks.down,
    name: '20261210_101330_article_hooks',
  },
  {
    up: migration_20261210_145452_game_details.up,
    down: migration_20261210_145452_game_details.down,
    name: '20261210_145452_game_details',
  },
  {
    up: migration_20261215_155657_game_lists.up,
    down: migration_20261215_155657_game_lists.down,
    name: '20261215_155657_game_lists',
  },
  {
    up: migration_20261216_094101_game_entry_list_before.up,
    down: migration_20261216_094101_game_entry_list_before.down,
    name: '20261216_094101_game_entry_list_before',
  },
  {
    up: migration_20261216_101022_game_lists_v2.up,
    down: migration_20261216_101022_game_lists_v2.down,
    name: '20261216_101022_game_lists_v2',
  },
  {
    up: migration_20261216_110000_game_stats_backfill.up,
    down: migration_20261216_110000_game_stats_backfill.down,
    name: '20261216_110000_game_stats_backfill',
  },
  {
    up: migration_20261216_130653_drop_list_before.up,
    down: migration_20261216_130653_drop_list_before.down,
    name: '20261216_130653_drop_list_before',
  },
  {
    up: migration_20261216_154312_runs_with_dlc.up,
    down: migration_20261216_154312_runs_with_dlc.down,
    name: '20261216_154312_runs_with_dlc',
  },
  {
    up: migration_20261217_113652_reader_profiles.up,
    down: migration_20261217_113652_reader_profiles.down,
    name: '20261217_113652_reader_profiles',
  },
  {
    up: migration_20261222_104805_semantic_search.up,
    down: migration_20261222_104805_semantic_search.down,
    name: '20261222_104805_semantic_search',
  },
  {
    up: migration_20261223_153121_monitoring.up,
    down: migration_20261223_153121_monitoring.down,
    name: '20261223_153121_monitoring',
  },
  {
    up: migration_20261225_101355_analytics.up,
    down: migration_20261225_101355_analytics.down,
    name: '20261225_101355_analytics',
  },
  {
    up: migration_20261231_120000_analytics_robot.up,
    down: migration_20261231_120000_analytics_robot.down,
    name: '20261231_120000_analytics_robot',
  },
]
