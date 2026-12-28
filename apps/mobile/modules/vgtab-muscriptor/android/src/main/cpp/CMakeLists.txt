cmake_minimum_required(VERSION 3.24)
project(vgtab_muscriptor LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 23)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

include(FetchContent)

# Optional override for offline/local checkout:
#   -DFETCHCONTENT_SOURCE_DIR_MUSCRIPTOR=/path/to/muscriptor.cpp
set(VGTAB_MUSCRIPTOR_COMMIT f8cbba4f1497e3183a32642a9a20ced78639e1ea)

set(MUSCRIPTOR_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(MUSCRIPTOR_BUILD_BENCH OFF CACHE BOOL "" FORCE)
set(BUILD_TESTING OFF CACHE BOOL "" FORCE)

# Prefer Vulkan GPU backend when NDK headers + host glslc are present; otherwise CPU.
find_program(VGTAB_GLSLC glslc)
if(VGTAB_GLSLC AND EXISTS "${CMAKE_SYSROOT}/usr/include/vulkan/vulkan.h")
    set(Vulkan_GLSLC_EXECUTABLE "${VGTAB_GLSLC}" CACHE FILEPATH "" FORCE)
    # Provide header-only SPIRV-Headers when system package / VULKAN_SDK is absent.
    find_package(SPIRV-Headers CONFIG QUIET)
    if(NOT SPIRV-Headers_FOUND)
        FetchContent_Declare(
            spirv_headers
            GIT_REPOSITORY https://github.com/KhronosGroup/SPIRV-Headers.git
            GIT_TAG        fb1379425b16e58dcbdda7be0f8604a7f5cdce78
            GIT_SHALLOW    TRUE
        )
        FetchContent_Populate(spirv_headers)
        set(VGTAB_SPIRV_CFG_DIR "${CMAKE_BINARY_DIR}/spirv-headers-cfg")
        file(MAKE_DIRECTORY "${VGTAB_SPIRV_CFG_DIR}")
        file(WRITE "${VGTAB_SPIRV_CFG_DIR}/SPIRV-HeadersConfig.cmake"
"if(NOT TARGET SPIRV-Headers::SPIRV-Headers)\n\
    add_library(SPIRV-Headers::SPIRV-Headers INTERFACE IMPORTED)\n\
    set_target_properties(SPIRV-Headers::SPIRV-Headers PROPERTIES INTERFACE_INCLUDE_DIRECTORIES \"${spirv_headers_SOURCE_DIR}/include\")\n\
endif()\n\
set(SPIRV-Headers_FOUND TRUE)\n"
        )
        set(SPIRV-Headers_DIR "${VGTAB_SPIRV_CFG_DIR}" CACHE PATH "" FORCE)
    endif()
    set(GGS_VULKAN ON CACHE BOOL "" FORCE)
    message(STATUS "vgtab-muscriptor: Vulkan enabled (glslc=${VGTAB_GLSLC})")
else()
    set(GGS_VULKAN OFF CACHE BOOL "" FORCE)
    message(STATUS "vgtab-muscriptor: Vulkan disabled (glslc=${VGTAB_GLSLC}); building CPU backend")
endif()

set(GGS_METAL OFF CACHE BOOL "" FORCE)
set(GGS_NATIVE OFF CACHE BOOL "" FORCE)
set(GGS_CPU_VARIANTS OFF CACHE BOOL "" FORCE)
set(GGS_GGML_FP32_ACCUM ON CACHE BOOL "" FORCE)

FetchContent_Declare(
    muscriptor_cpp
    GIT_REPOSITORY https://github.com/DamRsn/muscriptor.cpp.git
    GIT_TAG        ${VGTAB_MUSCRIPTOR_COMMIT}
    GIT_SHALLOW    FALSE
    SOURCE_SUBDIR  cpp
)
FetchContent_MakeAvailable(muscriptor_cpp)

# Android NDK ships Vulkan C headers (vulkan.h) without the C++ wrapper (vulkan.hpp).
# Fetch header-only KhronosGroup/Vulkan-Hpp (v1.3.275, matching NDK 27) when missing.
if(TARGET ggml-vulkan AND NOT EXISTS "${CMAKE_SYSROOT}/usr/include/vulkan/vulkan.hpp")
    FetchContent_Declare(
        vulkan_hpp
        GIT_REPOSITORY https://github.com/KhronosGroup/Vulkan-Hpp.git
        GIT_TAG        1a24b015830c116632a0723f3ccfd1f06009ce12
        GIT_SHALLOW    TRUE
    )
    FetchContent_Populate(vulkan_hpp)
    target_include_directories(ggml-vulkan PRIVATE "${vulkan_hpp_SOURCE_DIR}")
endif()

add_library(vgtab_muscriptor SHARED
    Resampler.cpp
    MuscriptorBridge.cpp
)

target_compile_features(vgtab_muscriptor PRIVATE cxx_std_23)
target_link_libraries(vgtab_muscriptor PRIVATE muscriptor_ggml log android)

if(ANDROID)
    # Required for 16 KB page alignment on Android 15+ devices.
    target_link_options(vgtab_muscriptor PRIVATE "-Wl,-z,max-page-size=16384")
endif()
