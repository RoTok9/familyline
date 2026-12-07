#!/bin/sh
# Sets the public support address on the website pages. Usage: tools/set_support.sh help@yourdomain.com
[ -n "$1" ] || { echo "usage: $0 address"; exit 1; }
cd "$(dirname "$0")/../site" && sed -i.bak "s/SUPPORT_EMAIL/$1/g" *.html && rm -f *.bak && echo "Support address set to $1"
