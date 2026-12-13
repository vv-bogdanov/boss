# Pinned third-party versions/hashes shared by scripts/ui.sh (ISO
# and online installs) and scripts/build-deb.sh (APT package).
# Sourced, not executed. Bump per the pin maintenance runbook in
# PLAN.md/STEP.md; install_extension EGO tags are per Shell version.
ARCMENU_TAG=75483
ARCMENU_SHA=ef414c90dcb5f2b0c6ccb5f8e59fd9963c584789d3d8d26740ddb731100c4b40
JUSTPERFECTION_TAG=79677
JUSTPERFECTION_SHA=ed221318cc0b652d7aabad9dbdebe9f2c4e6e13003b37b601b8c6556fb8294c3
AIO_TAG=75818
AIO_SHA=0ea9ce32f02320fc70ac40342b7b361d78dca608b90fa485e0e15f50b928ab23
AIO_LICENSE_SHA=3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986
WIN11_COMMIT=a5b460a407da143b32f19a503d7fcebb3edf2371
WIN11_SHORT=a5b460a
WIN11_SHA=358479b3113a96604eecf6a94ee099f72e8d46431242c7766c80c51db8bc981a
OPENCODE_VERSION=2.5.1
OPENCODE_DEB_SHA=9c0b7bb8da25c628a7dec41779d242b0fc330a6577238e29d382eb636324d3f2
# Wine first-run components (dl.winehq.org). Placed under
# /usr/share/wine/{mono,gecko} so wineboot installs them silently
# into new prefixes instead of download-prompting the user.
WINE_MONO_VERSION=11.3.0
WINE_MONO_SHA=df2dfc1665c2511882e7cabd56eafd0c0a3d94e5a7e86f969277f6c189d418d3
WINE_GECKO_VERSION=2.47.4
WINE_GECKO_X64_SHA=e590b7d988a32d6aa4cf1d8aa3aa3d33766fdd4cf4c89c2dcc2095ecb28d066f
WINE_GECKO_X86_SHA=26cecc47706b091908f7f814bddb074c61beb8063318e9efc5a7f789857793d6
