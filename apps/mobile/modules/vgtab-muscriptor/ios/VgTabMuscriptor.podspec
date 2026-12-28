Pod::Spec.new do |s|
  s.name           = 'VgTabMuscriptor'
  s.version        = '0.1.0'
  s.summary        = 'VGTab Phase 1 on-device MuScriptor (muscriptor.cpp / ggml) module'
  s.homepage       = 'https://github.com/vgtab/vgtab'
  s.license        = 'MIT'
  s.author         = 'VGTab'
  s.platforms      = { :ios => '16.0' }
  s.source         = { :path => '.' }
  s.source_files   = 'ios/**/*.{h,m,mm,swift}'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'AVFoundation', 'CoreMedia', 'Metal', 'Foundation'
  s.libraries      = 'c++'
  # NOTE: Building muscriptor.cpp + ggml-metal for iOS requires macOS/Xcode
  # with Metal toolchain (precompiled metallib via ggs_add_metal_library) and
  # a CMake build step producing libmuscriptor_ggml.a + ggml-static archives.
  # See VGTAB_AUDIO_TO_TAB_BLUEPRINT.md section 4.
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule',
    'CLANG_CXX_LANGUAGE_STANDARD' => 'c++23',
    'GCC_PREPROCESSOR_DEFINITIONS' => '$(inherited) VGTAB_HAS_MUSCRIPTOR_CPP=0'
  }
end
